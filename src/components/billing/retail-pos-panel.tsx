"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Barcode,
  CheckCircle2,
  Clock,
  CreditCard,
  Minus,
  PauseCircle,
  Play,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useRealtimeTable } from "@/lib/use-realtime-table";
import {
  buildPaymentBreakdown,
  checkoutPosInvoiceTx,
} from "@/lib/enterprise-tx";
import { useClinic } from "@/contexts/clinic-context";
import { formatCurrencyTHB, formatThaiDate } from "@/lib/utils";
import type {
  Invoice,
  Owner,
  PaymentMethod,
  PosParkedBill,
  Product,
  ProductCategory,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PromptPayQr } from "./promptpay-qr";

type PriceTier = "retail" | "wholesale10" | "wholesale15" | "custom";
type VatMode = "none" | "included" | "excluded";

interface CartLine {
  productId: string;
  sku: string;
  name: string;
  category: ProductCategory;
  unit: string;
  basePrice: number;
  unitPrice: number;
  quantity: number;
}

interface ParkedBill {
  id: string;
  label: string;
  ownerId: string;
  priceTier: PriceTier;
  customDiscountPct: string;
  extraDiscount: string;
  items: CartLine[];
  parkedAt: string;
}

const PARKED_BILLS_KEY = "zervy_vet_parked_bills_v1";

function calcTierPrice(basePrice: number, tier: PriceTier, customPct: number): number {
  if (tier === "wholesale10") return Number((basePrice * 0.9).toFixed(2));
  if (tier === "wholesale15") return Number((basePrice * 0.85).toFixed(2));
  if (tier === "custom") {
    const pct = Math.min(90, Math.max(0, customPct));
    return Number((basePrice * (1 - pct / 100)).toFixed(2));
  }
  return basePrice;
}

export function RetailPosPanel({
  onCompleted,
}: {
  onCompleted: () => Promise<void>;
}) {
  const { settings, currentStaff, activeBranchId, refreshQueueCounts } = useClinic();
  const barcodeRef = useRef<HTMLInputElement | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [owners, setOwners] = useState<Pick<Owner, "id" | "member_code" | "full_name" | "phone" | "discount_percent">[]>([]);
  const [loading, setLoading] = useState(true);

  const [barcodeInput, setBarcodeInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");

  // Cart & POS state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("");
  const [parkLabel, setParkLabel] = useState("");
  const [priceTier, setPriceTier] = useState<PriceTier>("retail");
  const [customDiscountPct, setCustomDiscountPct] = useState("20");
  const [extraDiscount, setExtraDiscount] = useState("0");
  const [vatMode, setVatMode] = useState<VatMode>("included");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [cashReceived, setCashReceived] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const configured = isSupabaseConfigured();
  const useLocalParkedRef = useRef(false);
  const [parkedBills, setParkedBills] = useState<ParkedBill[]>([]);
  const [lastReceipt, setLastReceipt] = useState<{
    invoice: Invoice;
    items: CartLine[];
    customerName: string;
    tierLabel: string;
  } | null>(null);

  const readLocalParkedBills = useCallback((): ParkedBill[] => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(PARKED_BILLS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ParkedBill[]) : [];
    } catch {
      return [];
    }
  }, []);

  const writeLocalParkedBills = useCallback((next: ParkedBill[]) => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(PARKED_BILLS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const mapRowToParkedBill = useCallback((row: PosParkedBill): ParkedBill => {
    const tier =
      row.price_tier === "wholesale10" ||
      row.price_tier === "wholesale15" ||
      row.price_tier === "custom"
        ? row.price_tier
        : "retail";
    return {
      id: row.id,
      label: row.label,
      ownerId: row.owner_id ?? "",
      priceTier: tier,
      customDiscountPct: row.custom_discount_pct ?? "20",
      extraDiscount: row.extra_discount ?? "0",
      items: Array.isArray(row.items_json)
        ? (row.items_json as unknown as CartLine[])
        : [],
      parkedAt: row.parked_at ?? row.created_at,
    };
  }, []);

  const loadParkedBills = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || useLocalParkedRef.current) {
      setParkedBills(readLocalParkedBills());
      return;
    }
    let query = supabase
      .from("pos_parked_bills")
      .select("*")
      .order("parked_at", { ascending: false });
    if (activeBranchId !== "all") {
      query = query.eq("branch_id", activeBranchId);
    }
    const { data, error } = await query;
    if (error) {
      if (
        error.message.includes("pos_parked_bills") ||
        error.message.includes("does not exist") ||
        error.code === "PGRST205" ||
        error.code === "42P01"
      ) {
        useLocalParkedRef.current = true;
        setParkedBills(readLocalParkedBills());
      }
      return;
    }
    const mapped = ((data ?? []) as PosParkedBill[]).map(mapRowToParkedBill);
    setParkedBills(mapped);
    writeLocalParkedBills(mapped);
  }, [activeBranchId, mapRowToParkedBill, readLocalParkedBills, writeLocalParkedBills]);

  useEffect(() => {
    void loadParkedBills();
  }, [loadParkedBills]);

  useRealtimeTable({
    channelName: `zervy-pos-parked-${activeBranchId}`,
    tables: ["pos_parked_bills"],
    onChange: loadParkedBills,
    pollIntervalMs: 20000,
    enabled: configured,
  });

  const persistParkedBillsLocal = useCallback(
    (next: ParkedBill[]) => {
      setParkedBills(next);
      writeLocalParkedBills(next);
    },
    [writeLocalParkedBills]
  );

  // Load products & owners
  const loadCatalog = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [prodRes, ownRes] = await Promise.all([
      supabase.from("products").select("*").order("name", { ascending: true }),
      supabase
        .from("owners")
        .select("id, member_code, full_name, phone, discount_percent")
        .order("full_name", { ascending: true })
        .limit(200),
    ]);
    if (!prodRes.error) setProducts((prodRes.data ?? []) as Product[]);
    if (!ownRes.error) {
      setOwners(
        (ownRes.data ?? []) as Pick<
          Owner,
          "id" | "member_code" | "full_name" | "phone" | "discount_percent"
        >[]
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const addProductToCart = useCallback(
    (product: Product) => {
      const pct = Number(customDiscountPct) || 0;
      const unitPrice = calcTierPrice(Number(product.sell_price), priceTier, pct);
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.productId === product.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
          return next;
        }
        return [
          ...prev,
          {
            productId: product.id,
            sku: product.sku,
            name: product.name,
            category: product.category,
            unit: product.base_unit || "ชิ้น",
            basePrice: Number(product.sell_price),
            unitPrice,
            quantity: 1,
          },
        ];
      });
    },
    [priceTier, customDiscountPct]
  );

  // Re-price all cart lines when price tier or custom wholesale % changes
  function applyPriceTier(nextTier: PriceTier, nextCustomPct = customDiscountPct) {
    setPriceTier(nextTier);
    const pct = Number(nextCustomPct) || 0;
    setCart((prev) =>
      prev.map((line) => ({
        ...line,
        unitPrice: calcTierPrice(line.basePrice, nextTier, pct),
      }))
    );
  }

  // Handle Barcode Scanner input (Enter key)
  function handleBarcodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;

    const exact = products.find((p) => p.sku.toLowerCase() === code);
    const fallback =
      exact ??
      products.find(
        (p) =>
          p.sku.toLowerCase().includes(code) || p.name.toLowerCase().includes(code)
      );

    if (!fallback) {
      toast.error(`ไม่พบสินค้าที่ตรงกับรหัส "${barcodeInput.trim()}"`);
      setBarcodeInput("");
      barcodeRef.current?.focus();
      return;
    }

    addProductToCart(fallback);
    toast.success(`เพิ่ม ${fallback.name} (+1)`);
    setBarcodeInput("");
    barcodeRef.current?.focus();
  }

  const handleParkBill = useCallback(async () => {
    if (cart.length === 0) {
      toast.info("ยังไม่มีสินค้าในตะกร้าสำหรับพักบิล");
      return;
    }
    const owner = owners.find((o) => o.id === selectedOwnerId);
    const label =
      parkLabel.trim() ||
      owner?.full_name ||
      `บิลพัก #${parkedBills.length + 1}`;
    const snapshotItems = [...cart];
    const parkedAt = new Date().toISOString();
    const localBill: ParkedBill = {
      id: `park-${Date.now()}`,
      label,
      ownerId: selectedOwnerId,
      priceTier,
      customDiscountPct,
      extraDiscount,
      items: snapshotItems,
      parkedAt,
    };

    const supabase = getSupabaseClient();
    let savedBill = localBill;
    if (supabase && !useLocalParkedRef.current) {
      const branchIdVal =
        activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId;
      const { data, error } = await supabase
        .from("pos_parked_bills")
        .insert({
          branch_id: branchIdVal,
          label,
          owner_id: selectedOwnerId || null,
          price_tier: priceTier,
          custom_discount_pct: customDiscountPct,
          extra_discount: extraDiscount,
          items_json: snapshotItems,
          parked_by: currentStaff.full_name,
          parked_at: parkedAt,
        })
        .select("*")
        .single();

      if (error) {
        if (
          error.message.includes("pos_parked_bills") ||
          error.message.includes("does not exist") ||
          error.code === "PGRST205" ||
          error.code === "42P01"
        ) {
          useLocalParkedRef.current = true;
          toast.warning(
            "พักบิลไว้ในเครื่องนี้แล้ว (รัน migration_phase5_sync_and_hardening.sql เพื่อซิงก์ข้ามเคาน์เตอร์)"
          );
        } else {
          toast.error(`พักบิลไม่สำเร็จ: ${error.message}`);
          return;
        }
      } else if (data) {
        savedBill = mapRowToParkedBill(data as PosParkedBill);
      }
    }

    persistParkedBillsLocal([savedBill, ...parkedBills]);
    setCart([]);
    setSelectedOwnerId("");
    setParkLabel("");
    setExtraDiscount("0");
    setCashReceived("");
    toast.success(`พักบิล "${label}" ไว้เรียบร้อย (F11)`);
  }, [
    cart,
    owners,
    selectedOwnerId,
    parkLabel,
    parkedBills,
    priceTier,
    customDiscountPct,
    extraDiscount,
    activeBranchId,
    currentStaff.branch_id,
    currentStaff.full_name,
    mapRowToParkedBill,
    persistParkedBillsLocal,
  ]);

  // F11 keyboard shortcut for Hold Bill (matching legacy POS workflow!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        void handleParkBill();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleParkBill]);

  async function handleResumeBill(bill: ParkedBill) {
    if (cart.length > 0) {
      await handleParkBill();
    }
    setCart(bill.items);
    setSelectedOwnerId(bill.ownerId);
    setPriceTier(bill.priceTier);
    setCustomDiscountPct(bill.customDiscountPct);
    setExtraDiscount(bill.extraDiscount);
    setParkLabel(bill.label);

    const supabase = getSupabaseClient();
    if (supabase && !useLocalParkedRef.current && !bill.id.startsWith("park-")) {
      await supabase.from("pos_parked_bills").delete().eq("id", bill.id);
    }
    setParkedBills((prev) => {
      const next = prev.filter((b) => b.id !== bill.id);
      writeLocalParkedBills(next);
      return next;
    });
    toast.success(`เรียกคืนบิล "${bill.label}" แล้ว`);
  }

  async function handleDeleteParked(id: string) {
    const supabase = getSupabaseClient();
    if (supabase && !useLocalParkedRef.current && !id.startsWith("park-")) {
      const { error } = await supabase.from("pos_parked_bills").delete().eq("id", id);
      if (error) {
        toast.error(`ลบบิลที่พักไว้ไม่สำเร็จ: ${error.message}`);
        return;
      }
    }
    persistParkedBillsLocal(parkedBills.filter((b) => b.id !== id));
    toast.success("ลบบิลที่พักไว้แล้ว");
  }

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (catFilter !== "all" && p.category !== catFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [products, searchQuery, catFilter]);

  // Totals
  const selectedOwner = owners.find((o) => o.id === selectedOwnerId) ?? null;
  const subtotal = cart.reduce((s, c) => s + c.unitPrice * c.quantity, 0);
  const memberPct = Number(selectedOwner?.discount_percent ?? 0);
  const memberDiscount = Number(((subtotal * memberPct) / 100).toFixed(2));
  const extraDiscNum = Math.max(0, Number(extraDiscount) || 0);
  const afterDiscount = Math.max(0, subtotal - memberDiscount - extraDiscNum);

  const vatAmount =
    vatMode === "excluded"
      ? Number((afterDiscount * 0.07).toFixed(2))
      : vatMode === "included"
        ? Number(((afterDiscount * 7) / 107).toFixed(2))
        : 0;

  const grandTotal =
    vatMode === "excluded"
      ? Number((afterDiscount + vatAmount).toFixed(2))
      : Number(afterDiscount.toFixed(2));

  const cashReceivedNum = Number(cashReceived) || 0;
  const cashChange = Math.max(0, Number((cashReceivedNum - grandTotal).toFixed(2)));

  const tierLabel =
    priceTier === "retail"
      ? "ราคาปลีก"
      : priceTier === "wholesale10"
        ? "ราคาส่ง (-10%)"
        : priceTier === "wholesale15"
          ? "ราคาส่ง (-15%)"
          : `ราคาส่ง (-${customDiscountPct}%)`;

  async function handleCheckout() {
    const supabase = getSupabaseClient();
    if (!supabase || cart.length === 0) return;

    setSubmitting(true);
    try {
      const breakdown = buildPaymentBreakdown({
        paymentMethod,
        paidAmount: grandTotal,
      });

      const txRes = await checkoutPosInvoiceTx(supabase, {
        ownerId: selectedOwnerId || null,
        customerNameFallback: selectedOwner?.full_name ?? "ลูกค้าทั่วไป (หน้าร้าน)",
        branchId:
          activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId,
        subtotal,
        memberDiscount,
        extraDiscount: extraDiscNum,
        vatAmount,
        grandTotal,
        paymentMethod,
        paymentBreakdown: breakdown,
        receiptType: vatMode === "none" ? "receipt" : "tax_invoice",
        issuedBy: currentStaff.full_name,
        items: cart.map((c) => ({
          product_id: c.productId,
          item_name: c.name,
          category: c.category,
          quantity: c.quantity,
          unit: c.unit,
          unit_price: c.unitPrice,
        })),
      });

      if (txRes.warnings.length > 0) {
        toast.warning(
          `ขายสำเร็จ (${txRes.invoice.invoice_no}) แต่สต็อกบางรายการไม่พอ: ${txRes.warnings[0]}`
        );
      } else {
        toast.success(`รับชำระหน้าร้าน ${txRes.invoice.invoice_no} เรียบร้อยแล้ว`);
      }

      setLastReceipt({
        invoice: txRes.invoice,
        items: [...cart],
        customerName: txRes.customerName,
        tierLabel,
      });
      setCart([]);
      setSelectedOwnerId("");
      setParkLabel("");
      setExtraDiscount("0");
      setCashReceived("");
      await Promise.all([loadCatalog(), onCompleted(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ปิดบิลหน้าร้านไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Parked Bills Strip (Hold Bill F11) */}
      {parkedBills.length > 0 && (
        <Card className="no-print border-[#99F6E4] bg-[#F0FDFA]">
          <CardBody className="flex flex-wrap items-center gap-2 py-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
              <Clock className="h-4 w-4" />
              บิลที่พักไว้ ({parkedBills.length}):
            </span>
            {parkedBills.map((b) => {
              const total = b.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
              return (
                <div
                  key={b.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#99F6E4] bg-white px-3 py-1 text-xs shadow-xs"
                >
                  <span className="font-bold text-[#042130]">{b.label}</span>
                  <span className="text-[#0F766E] font-semibold">
                    {formatCurrencyTHB(total)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleResumeBill(b)}
                    className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-[#0F766E] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#115E59]"
                  >
                    <Play className="h-2.5 w-2.5" />
                    เรียกคืน
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteParked(b.id)}
                    aria-label="ลบบิลที่พัก"
                    className="text-[#666666] hover:text-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </CardBody>
        </Card>
      )}

      <div className="no-print grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Barcode Scanner + Catalog */}
        <div className="space-y-4 lg:col-span-7">
          {/* Barcode Scanner Auto-Add Box */}
          <Card>
            <CardBody className="space-y-3">
              <form onSubmit={handleBarcodeSubmit} className="flex flex-wrap gap-2">
                <div className="relative min-w-0 flex-1 basis-[200px]">
                  <Barcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0D9488]" />
                  <Input
                    ref={barcodeRef}
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="ยิงปืนบาร์โค้ด หรือพิมพ์รหัส SKU แล้วกด Enter..."
                    className="pl-9 font-medium"
                  />
                </div>
                <Button type="submit" size="sm">
                  <Plus className="h-4 w-4" />
                  เพิ่มลงบิล
                </Button>
              </form>

              {/* Price Tier Switcher (Retail vs Wholesale) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] pt-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#042130]">
                  <Tag className="h-3.5 w-3.5 text-[#0D9488]" />
                  ระดับราคา:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["retail", "ราคาปลีก"],
                      ["wholesale10", "ขายส่ง -10%"],
                      ["wholesale15", "ขายส่ง -15%"],
                      ["custom", "ส่งกำหนดเอง"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyPriceTier(key)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        priceTier === key
                          ? "bg-[#0F766E] text-white"
                          : "border border-[#E5E5E5] bg-white text-[#535862] hover:bg-[#F6F9FA]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  {priceTier === "custom" && (
                    <div className="inline-flex items-center gap-1">
                      <Input
                        type="number"
                        min="0"
                        max="90"
                        value={customDiscountPct}
                        onChange={(e) => {
                          setCustomDiscountPct(e.target.value);
                          applyPriceTier("custom", e.target.value);
                        }}
                        className="h-7 w-16 px-2 text-center text-xs"
                      />
                      <span className="text-xs font-semibold text-[#535862]">%</span>
                    </div>
                  )}
                </div>
              </div>
            </CardBody>
          </Card>

          {/* Searchable Product Grid */}
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-0 flex-1 basis-[180px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาสินค้า ยา อาหารสัตว์..."
                  className="pl-9"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="min-h-[44px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold text-[#042130]"
              >
                <option value="all">ทุกหมวดหมู่</option>
                <option value="food">อาหารสัตว์</option>
                <option value="medicine">ยา</option>
                <option value="supply">เวชภัณฑ์ / อุปกรณ์</option>
                <option value="vaccine">วัคซีน</option>
                <option value="service">บริการ</option>
              </select>
            </CardHeader>
            <CardBody>
              {loading ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="sf-skeleton h-20 rounded-xl" />
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#666666]">
                  ไม่พบสินค้าที่ตรงกับคำค้นหา
                </p>
              ) : (
                <div className="grid max-h-[430px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
                  {filteredProducts.map((p) => {
                    const effectivePrice = calcTierPrice(
                      Number(p.sell_price),
                      priceTier,
                      Number(customDiscountPct) || 0
                    );
                    const low = p.is_track_stock && Number(p.stock_qty) <= Number(p.reorder_point);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addProductToCart(p)}
                        className="flex flex-col justify-between rounded-xl border border-[#E5E5E5] bg-white p-3 text-left transition-all hover:border-[#0D9488] hover:bg-[#F0FDFA] active:scale-[0.98]"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[10px] font-semibold text-[#666666]">
                              {p.sku}
                            </span>
                            {p.is_track_stock && (
                              <span
                                className={`text-[10px] font-bold ${
                                  low ? "text-red-600" : "text-[#535862]"
                                }`}
                              >
                                คงเหลือ {p.stock_qty}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs font-bold text-[#042130]">
                            {p.name}
                          </p>
                        </div>
                        <div className="mt-2 flex items-baseline justify-between gap-1">
                          <span className="text-sm font-extrabold text-[#0F766E]">
                            {formatCurrencyTHB(effectivePrice)}
                          </span>
                          {effectivePrice < Number(p.sell_price) && (
                            <span className="text-[10px] text-[#94A3B8] line-through">
                              {formatCurrencyTHB(Number(p.sell_price))}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Right: POS Cart + Hold Bill + Checkout */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#0D9488]" />
                <h3 className="text-sm font-bold text-[#042130]">
                  ตะกร้าขายหน้าร้าน ({cart.length})
                </h3>
                <Badge tone="brand">{tierLabel}</Badge>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleParkBill}
                disabled={cart.length === 0}
                title="พักการขายชั่วคราว (ปุ่มลัด F11)"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                พักบิล (F11)
              </Button>
            </CardHeader>

            <CardBody className="space-y-4">
              {/* Optional Member Selector + Note for Parked Bill */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#535862]">
                    <User className="h-3 w-3" />
                    ลูกค้า (ไม่เลือก = ลูกค้าทั่วไป)
                  </label>
                  <select
                    value={selectedOwnerId}
                    onChange={(e) => setSelectedOwnerId(e.target.value)}
                    className="min-h-[38px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-xs text-[#042130]"
                  >
                    <option value="">ลูกค้าทั่วไป (หน้าร้าน)</option>
                    {owners
                      .filter((o) => o.member_code !== "MEM-WALKIN")
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.full_name} ({o.phone})
                          {Number(o.discount_percent) > 0
                            ? ` -${o.discount_percent}%`
                            : ""}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#535862]">
                    ชื่อ/หมายเหตุพักบิล
                  </label>
                  <Input
                    value={parkLabel}
                    onChange={(e) => setParkLabel(e.target.value)}
                    placeholder="เช่น ลูกค้าเสื้อฟ้า..."
                    className="min-h-[38px] text-xs"
                  />
                </div>
              </div>

              {/* Cart Items */}
              {cart.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CCCCCC] py-8 text-center text-xs text-[#666666]">
                  สแกนบาร์โค้ดหรือคลิกสินค้าด้านซ้ายเพื่อเพิ่มลงตะกร้า
                </div>
              ) : (
                <div className="max-h-60 divide-y divide-[#E5E5E5] overflow-y-auto rounded-xl border border-[#E5E5E5]">
                  {cart.map((line) => (
                    <div
                      key={line.productId}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-[#042130]">{line.name}</p>
                        <p className="text-[11px] text-[#535862]">
                          {formatCurrencyTHB(line.unitPrice)} / {line.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((c) =>
                                  c.productId === line.productId
                                    ? { ...c, quantity: c.quantity - 1 }
                                    : c
                                )
                                .filter((c) => c.quantity > 0)
                            )
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E5E5E5] hover:bg-[#F6F9FA]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center font-bold text-[#042130]">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((c) =>
                                c.productId === line.productId
                                  ? { ...c, quantity: c.quantity + 1 }
                                  : c
                              )
                            )
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E5E5E5] hover:bg-[#F6F9FA]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="w-20 text-right font-bold text-[#0F766E]">
                        {formatCurrencyTHB(line.unitPrice * line.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Discounts & VAT */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#535862]">
                    ส่วนลดท้ายบิล (บาท)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={extraDiscount}
                    onChange={(e) => setExtraDiscount(e.target.value)}
                    className="min-h-[38px] text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#535862]">
                    VAT 7%
                  </label>
                  <select
                    value={vatMode}
                    onChange={(e) => setVatMode(e.target.value as VatMode)}
                    className="min-h-[38px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-xs"
                  >
                    <option value="included">รวม VAT 7%</option>
                    <option value="excluded">บวก VAT 7%</option>
                    <option value="none">ไม่คิด VAT</option>
                  </select>
                </div>
              </div>

              {/* Payment Method */}
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["cash", "เงินสด"],
                    ["transfer", "โอน / QR"],
                    ["credit_card", "บัตรเครดิต"],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`min-h-[38px] rounded-full border text-xs font-semibold transition-colors ${
                      paymentMethod === m
                        ? "border-[#0F766E] bg-[#0F766E] text-white"
                        : "border-[#E5E5E5] bg-white text-[#535862] hover:bg-[#F6F9FA]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Cash Change Calculator */}
              {paymentMethod === "cash" && cart.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-[#F6F9FA] p-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#535862]">
                      รับเงินสด (บาท)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder={String(grandTotal)}
                      className="min-h-[36px] bg-white text-xs font-bold"
                    />
                  </div>
                  <div className="flex flex-col justify-center text-right">
                    <span className="text-[11px] text-[#535862]">เงินทอน</span>
                    <span className="text-base font-extrabold text-[#0F766E]">
                      {formatCurrencyTHB(cashChange)}
                    </span>
                  </div>
                </div>
              )}

              {/* PromptPay QR */}
              {paymentMethod === "transfer" && grandTotal > 0 && (
                <PromptPayQr
                  promptpayId={settings.promptpay_id || ""}
                  amount={grandTotal}
                  clinicName={settings.clinic_name}
                  bankName={settings.bank_name}
                  bankAccountName={settings.bank_account_name}
                  bankAccountNo={settings.bank_account_no}
                />
              )}

              {/* Grand Total & Submit */}
              <div className="space-y-2 border-t border-[#E5E5E5] pt-3">
                <div className="flex items-center justify-between text-xs text-[#535862]">
                  <span>ยอดรวม ({cart.reduce((s, c) => s + c.quantity, 0)} ชิ้น)</span>
                  <span>{formatCurrencyTHB(subtotal)}</span>
                </div>
                {memberDiscount > 0 && (
                  <div className="flex items-center justify-between text-xs text-[#0F766E]">
                    <span>ส่วนลดสมาชิก ({memberPct}%)</span>
                    <span>-{formatCurrencyTHB(memberDiscount)}</span>
                  </div>
                )}
                {vatAmount > 0 && (
                  <div className="flex items-center justify-between text-xs text-[#535862]">
                    <span>ภาษีมูลค่าเพิ่ม 7%</span>
                    <span>{formatCurrencyTHB(vatAmount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-lg font-extrabold text-[#042130]">
                  <span>ยอดสุทธิ</span>
                  <span className="text-[#0F766E]">{formatCurrencyTHB(grandTotal)}</span>
                </div>

                <Button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => void handleCheckout()}
                  className="mt-2 w-full"
                >
                  <CreditCard className="h-4 w-4" />
                  {submitting ? "กำลังบันทึก..." : "รับชำระเงิน & ตัดสต็อก"}
                </Button>
              </div>
            </CardBody>
          </Card>

          {/* Last POS Receipt Quick Print */}
          {lastReceipt && (
            <Card className="border-[#99F6E4] bg-[#F0FDFA]">
              <CardBody className="flex items-center justify-between gap-2 py-3">
                <div className="flex items-center gap-2 text-xs">
                  <CheckCircle2 className="h-4 w-4 text-[#0D9488]" />
                  <div>
                    <p className="font-bold text-[#042130]">
                      ใบเสร็จล่าสุด: {lastReceipt.invoice.invoice_no}
                    </p>
                    <p className="text-[#0F766E]">
                      {lastReceipt.customerName} ·{" "}
                      {formatCurrencyTHB(Number(lastReceipt.invoice.paid_amount))}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => window.print()}
                >
                  <Printer className="h-3.5 w-3.5" />
                  พิมพ์ใบเสร็จ
                </Button>
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      {/* Printable 80mm Receipt for Retail POS */}
      {lastReceipt && (
        <div className="hidden print:block">
          <div className="mx-auto w-[80mm] border border-black p-3 text-black">
            <div className="border-b border-dashed border-black pb-2 text-center">
              {settings.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={settings.logo_url}
                  alt={settings.clinic_name}
                  className="mx-auto mb-1 h-10 object-contain"
                />
              )}
              <p className="text-xs font-bold">{settings.clinic_name}</p>
              {settings.tax_id && (
                <p className="text-[10px]">เลขผู้เสียภาษี: {settings.tax_id}</p>
              )}
              <p className="text-[10px]">
                ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ ({lastReceipt.tierLabel})
              </p>
              <p className="text-[10px]">
                {lastReceipt.invoice.invoice_no} ·{" "}
                {formatThaiDate(lastReceipt.invoice.issued_at)}
              </p>
            </div>
            <div className="my-2 space-y-1 border-b border-dashed border-black pb-2 text-[11px]">
              <p>ลูกค้า: {lastReceipt.customerName}</p>
              {lastReceipt.items.map((it) => (
                <div key={it.productId} className="flex justify-between gap-2">
                  <span>
                    {it.name} ×{it.quantity}
                  </span>
                  <span>{formatCurrencyTHB(it.unitPrice * it.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-0.5 text-[11px]">
              <div className="flex justify-between font-bold">
                <span>รวมสุทธิ</span>
                <span>{formatCurrencyTHB(Number(lastReceipt.invoice.grand_total))}</span>
              </div>
              <p className="pt-2 text-center text-[10px]">
                ผู้รับเงิน: {lastReceipt.invoice.issued_by || currentStaff.full_name}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
