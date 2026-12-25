"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Database,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import { formatCurrencyTHB, formatThaiDate } from "@/lib/utils";
import type { Product, ProductBatch, ProductCategory, StockMovement } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PoPanel } from "./po-panel";
import { StockCountPanel } from "./stock-count-panel";
import { TransferPanel } from "./transfer-panel";

const CATEGORY_LABEL: Record<ProductCategory, string> = {
  medicine: "ยา",
  vaccine: "วัคซีน",
  supply: "เวชภัณฑ์",
  service: "บริการ",
  food: "อาหาร",
  grooming: "อาบน้ำ-ตัดขน",
  boarding: "ฝากเลี้ยง",
};

interface ExpiringBatch extends ProductBatch {
  products?: Pick<Product, "name" | "sku" | "base_unit"> | null;
}

export function InventoryView() {
  const configured = isSupabaseConfigured();
  const { canSeeCostAndProfit } = useClinic();
  const [products, setProducts] = useState<Product[]>([]);
  const [expiringBatches, setExpiringBatches] = useState<ExpiringBatch[]>([]);
  const [loading, setLoading] = useState<boolean>(configured);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [totalProductsCount, setTotalProductsCount] = useState(0);
  const [tab, setTab] = useState<"all" | "low" | "expiring" | "po" | "count" | "transfer">("all");

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setVisibleLimit(50);
    }, 250);
    return () => window.clearTimeout(t);
  }, [query]);

  // Add Product modal
  const [addOpen, setAddOpen] = useState(false);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ProductCategory>("medicine");
  const [baseUnit, setBaseUnit] = useState("เม็ด");
  const [packUnit, setPackUnit] = useState("แผง");
  const [convRate, setConvRate] = useState("10");
  const [costPrice, setCostPrice] = useState("0");
  const [sellPrice, setSellPrice] = useState("0");
  const [reorderPoint, setReorderPoint] = useState("10");
  const [usageInst, setUsageInst] = useState("");
  const [drugControlClass, setDrugControlClass] = useState<"general" | "dangerous" | "special_control">("general");
  const [fdaRegNo, setFdaRegNo] = useState("");
  const [savingProd, setSavingProd] = useState(false);

  // Product Detail & Stock Card modal
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [detailBatches, setDetailBatches] = useState<ProductBatch[]>([]);
  const [detailMovements, setDetailMovements] = useState<StockMovement[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  async function openProductDetail(product: Product) {
    setDetailProduct(product);
    setDetailBatches([]);
    setDetailMovements([]);
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoadingDetail(true);
    try {
      const [batRes, movRes] = await Promise.all([
        supabase
          .from("product_batches")
          .select("*")
          .eq("product_id", product.id)
          .gt("qty_remaining", 0)
          .order("expiry_date", { ascending: true }),
        supabase
          .from("stock_movements")
          .select("*")
          .eq("product_id", product.id)
          .order("created_at", { ascending: false })
          .limit(15),
      ]);
      if (!batRes.error && Array.isArray(batRes.data)) {
        setDetailBatches(batRes.data as ProductBatch[]);
      }
      if (!movRes.error && Array.isArray(movRes.data)) {
        setDetailMovements(movRes.data as StockMovement[]);
      }
    } catch {
      setDetailBatches([]);
      setDetailMovements([]);
    } finally {
      setLoadingDetail(false);
    }
  }

  // Edit / Delete Product modal
  const [editTarget, setEditTarget] = useState<Product | null>(null);
  const [editSku, setEditSku] = useState("");
  const [editBarcode, setEditBarcode] = useState("");
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState<ProductCategory>("medicine");
  const [editBaseUnit, setEditBaseUnit] = useState("เม็ด");
  const [editPackUnit, setEditPackUnit] = useState("");
  const [editConvRate, setEditConvRate] = useState("1");
  const [editCostPrice, setEditCostPrice] = useState("0");
  const [editSellPrice, setEditSellPrice] = useState("0");
  const [editReorderPoint, setEditReorderPoint] = useState("5");
  const [editTrackStock, setEditTrackStock] = useState(true);
  const [editUsageInst, setEditUsageInst] = useState("");
  const [editDrugControlClass, setEditDrugControlClass] = useState<"general" | "dangerous" | "special_control">("general");
  const [editFdaRegNo, setEditFdaRegNo] = useState("");
  const [savingEditProd, setSavingEditProd] = useState(false);
  const [deleteProdTarget, setDeleteProdTarget] = useState<Product | null>(null);
  const [deletingProd, setDeletingProd] = useState(false);

  function openEditProduct(p: Product) {
    setEditTarget(p);
    setEditSku(p.sku || "");
    setEditBarcode(p.barcode || "");
    setEditName(p.name || "");
    setEditCategory(p.category);
    setEditBaseUnit(p.base_unit || "ชิ้น");
    setEditPackUnit(p.pack_unit || "");
    setEditConvRate(String(p.conversion_rate ?? 1));
    setEditCostPrice(String(p.cost_price ?? 0));
    setEditSellPrice(String(p.sell_price ?? 0));
    setEditReorderPoint(String(p.reorder_point ?? 5));
    setEditTrackStock(Boolean(p.is_track_stock));
    setEditUsageInst(p.default_usage_instruction || "");
    setEditDrugControlClass(
      p.drug_control_class === "dangerous" || p.drug_control_class === "special_control"
        ? p.drug_control_class
        : "general"
    );
    setEditFdaRegNo(p.fda_reg_no || "");
  }

  async function handleSaveEditProduct(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !editTarget || !editName.trim() || !editSku.trim()) return;

    setSavingEditProd(true);
    try {
      const patch: Record<string, unknown> = {
        sku: editSku.trim(),
        barcode: editBarcode.trim() || null,
        name: editName.trim(),
        category: editCategory,
        base_unit: editBaseUnit.trim() || "ชิ้น",
        pack_unit: editPackUnit.trim() || null,
        conversion_rate: Math.max(1, Number(editConvRate) || 1),
        sell_price: Math.max(0, Number(editSellPrice) || 0),
        reorder_point: Math.max(0, Number(editReorderPoint) || 0),
        is_track_stock: editTrackStock,
        default_usage_instruction: editUsageInst.trim() || null,
        drug_control_class: editDrugControlClass,
        fda_reg_no: editFdaRegNo.trim() || null,
        updated_at: new Date().toISOString(),
      };
      if (canSeeCostAndProfit) {
        patch.cost_price = Math.max(0, Number(editCostPrice) || 0);
      }

      let { error } = await supabase
        .from("products")
        .update(patch)
        .eq("id", editTarget.id);

      if (
        error &&
        (error.message.includes("drug_control_class") ||
          error.message.includes("fda_reg_no"))
      ) {
        delete patch.drug_control_class;
        delete patch.fda_reg_no;
        const retry = await supabase
          .from("products")
          .update(patch)
          .eq("id", editTarget.id);
        error = retry.error;
        if (!error) {
          toast.warning(
            "อัปเดตสินค้าแล้ว (รัน migration_phase6_clinical_safety_and_import.sql เพื่อบันทึกข้อมูล ข.ย./เลขทะเบียนยา)"
          );
          setEditTarget(null);
          if (detailProduct?.id === editTarget.id) setDetailProduct(null);
          await loadInventory();
          return;
        }
      }

      if (error) throw new Error(error.message);
      toast.success(`อัปเดตข้อมูล "${editName.trim()}" เรียบร้อยแล้ว`);
      setEditTarget(null);
      if (detailProduct?.id === editTarget.id) setDetailProduct(null);
      await loadInventory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "แก้ไขสินค้าไม่สำเร็จ");
    } finally {
      setSavingEditProd(false);
    }
  }

  async function handleDeleteProduct() {
    if (!canSeeCostAndProfit) {
      toast.error("เฉพาะผู้บริหารคลินิก (Admin) เท่านั้นที่ลบรายการสินค้าได้");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase || !deleteProdTarget) return;

    setDeletingProd(true);
    try {
      const { error } = await supabase
        .from("products")
        .delete()
        .eq("id", deleteProdTarget.id);
      if (error) {
        if (error.message.toLowerCase().includes("foreign key") || error.code === "23503") {
          throw new Error(
            "ไม่สามารถลบรายการที่มีประวัติสั่งจ่ายหรือรับเข้าแล้วได้ (แนะนำให้แก้ไขชื่อหรือตั้งคงเหลือเป็น 0 แทน)"
          );
        }
        throw new Error(error.message);
      }
      toast.success(`ลบรายการ "${deleteProdTarget.name}" แล้ว`);
      setDeleteProdTarget(null);
      if (detailProduct?.id === deleteProdTarget.id) setDetailProduct(null);
      await loadInventory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ลบสินค้าไม่สำเร็จ");
    } finally {
      setDeletingProd(false);
    }
  }

  // Receive Stock modal
  const [receiveTarget, setReceiveTarget] = useState<Product | null>(null);
  const [lotNo, setLotNo] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [packQty, setPackQty] = useState("1");
  const [savingBatch, setSavingBatch] = useState(false);

  const loadInventory = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const in60Days = new Date();
    in60Days.setDate(in60Days.getDate() + 60);
    const limitDate = in60Days.toISOString().slice(0, 10);

    const qSafe = debouncedQuery.replace(/[%_,()]/g, " ").trim();
    let prodQ = supabase
      .from("products")
      .select("*", { count: "exact" })
      .order("name", { ascending: true });

    if (qSafe && typeof prodQ.or === "function") {
      prodQ = prodQ.or(
        `name.ilike.%${qSafe}%,sku.ilike.%${qSafe}%,barcode.ilike.%${qSafe}%`
      );
    }
    if (tab !== "low" && typeof prodQ.range === "function") {
      prodQ = prodQ.range(0, Math.max(49, visibleLimit - 1));
    }

    const [prodRes, batchRes] = await Promise.all([
      prodQ,
      supabase
        .from("product_batches")
        .select("*, products:product_id (name, sku, base_unit)")
        .gt("qty_remaining", 0)
        .lte("expiry_date", limitDate)
        .order("expiry_date", { ascending: true }),
    ]);

    if (!prodRes.error) {
      const list = (prodRes.data ?? []) as Product[];
      setProducts(list);
      setTotalProductsCount(prodRes.count ?? list.length);
    }
    if (!batchRes.error) setExpiringBatches((batchRes.data ?? []) as ExpiringBatch[]);
    setLoading(false);
  }, [debouncedQuery, visibleLimit, tab]);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  const lowStockList = useMemo(
    () =>
      products.filter(
        (p) => p.is_track_stock && Number(p.stock_qty) <= Number(p.reorder_point)
      ),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const base = tab === "low" ? lowStockList : products;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [products, lowStockList, tab, query]);

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !sku.trim() || !name.trim()) return;

    setSavingProd(true);
    try {
      const insertPayload: Record<string, unknown> = {
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        category,
        base_unit: baseUnit.trim() || "ชิ้น",
        pack_unit: packUnit.trim() || null,
        conversion_rate: Number(convRate) || 1,
        cost_price: Number(costPrice) || 0,
        sell_price: Number(sellPrice) || 0,
        stock_qty: 0,
        reorder_point: Number(reorderPoint) || 10,
        is_track_stock: category !== "service" && category !== "grooming" && category !== "boarding",
        default_usage_instruction: usageInst.trim() || null,
        drug_control_class: drugControlClass,
        fda_reg_no: fdaRegNo.trim() || null,
      };
      let { error } = await supabase.from("products").insert(insertPayload);
      if (
        error &&
        (error.message.includes("drug_control_class") ||
          error.message.includes("fda_reg_no"))
      ) {
        delete insertPayload.drug_control_class;
        delete insertPayload.fda_reg_no;
        const retry = await supabase.from("products").insert(insertPayload);
        error = retry.error;
      }
      if (error) throw new Error(error.message);
      toast.success(`เพิ่ม ${name.trim()} แล้ว`);
      setAddOpen(false);
      setSku("");
      setName("");
      setUsageInst("");
      setDrugControlClass("general");
      setFdaRegNo("");
      await loadInventory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เพิ่มสินค้าไม่สำเร็จ");
    } finally {
      setSavingProd(false);
    }
  }

  async function handleReceiveBatch(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !receiveTarget || !lotNo.trim() || !expiryDate) return;

    const rate = Number(receiveTarget.conversion_rate || 1);
    const addedBaseQty = Number(((Number(packQty) || 0) * rate).toFixed(2));
    if (addedBaseQty <= 0) return;

    setSavingBatch(true);
    try {
      const { data: batch, error: bErr } = await supabase
        .from("product_batches")
        .insert({
          product_id: receiveTarget.id,
          lot_no: lotNo.trim(),
          expiry_date: expiryDate,
          qty_remaining: addedBaseQty,
          cost_price: Number(receiveTarget.cost_price ?? 0),
        })
        .select()
        .single();

      if (bErr) throw new Error(bErr.message);

      await supabase.from("stock_movements").insert({
        product_id: receiveTarget.id,
        batch_id: batch?.id ?? null,
        movement_type: "in",
        qty_change: addedBaseQty,
        ref_type: "receive",
        note: `รับเข้า Lot ${lotNo.trim()} (${packQty} ${receiveTarget.pack_unit || receiveTarget.base_unit})`,
      });

      const nextQty = Number(
        (Number(receiveTarget.stock_qty) + addedBaseQty).toFixed(2)
      );
      await supabase
        .from("products")
        .update({ stock_qty: nextQty, updated_at: new Date().toISOString() })
        .eq("id", receiveTarget.id);

      toast.success(
        `รับเข้า ${receiveTarget.name} +${addedBaseQty} ${receiveTarget.base_unit}`
      );
      setReceiveTarget(null);
      setLotNo("");
      setExpiryDate("");
      setPackQty("1");
      await loadInventory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "รับเข้าคลังไม่สำเร็จ");
    } finally {
      setSavingBatch(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap rounded-[45px] border border-[#E5E5E5] bg-white p-1">
          <button
            type="button"
            onClick={() => setTab("all")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === "all" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            ทั้งหมด ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("low")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === "low" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            สต็อกต่ำ ({lowStockList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("expiring")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === "expiring" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            ใกล้หมดอายุ 60 วัน ({expiringBatches.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("po")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === "po" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            ใบสั่งซื้อ (PO)
          </button>
          <button
            type="button"
            onClick={() => setTab("count")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === "count" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            ตรวจนับสต็อก
          </button>
          <button
            type="button"
            onClick={() => setTab("transfer")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === "transfer" ? "bg-[#0F766E] text-white" : "text-[#535862]"
            }`}
          >
            โอนระหว่างสาขา
          </button>
        </div>

        <Button
          type="button"
          onClick={() => setAddOpen(true)}
          disabled={!configured}
        >
          <Plus className="h-4 w-4" />
          เพิ่มยา / สินค้า
        </Button>
      </div>

      {!configured && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>ยังไม่ได้เชื่อมต่อฐานข้อมูล</span>
        </div>
      )}

      {tab === "po" ? (
        <PoPanel
          lowStockProducts={lowStockList}
          onStockUpdated={loadInventory}
        />
      ) : tab === "count" ? (
        <StockCountPanel products={products} onAdjusted={loadInventory} />
      ) : tab === "transfer" ? (
        <TransferPanel products={products} onTransferred={loadInventory} />
      ) : tab === "expiring" ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600" />
              <h2 className="text-sm font-bold text-[#042130]">
                รายการใกล้หมดอายุภายใน 60 วัน
              </h2>
            </div>
          </CardHeader>
          <CardBody>
            {expiringBatches.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">
                ไม่มี Lot ที่ใกล้หมดอายุ
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2.5 pr-3">สินค้า</th>
                      <th className="pb-2.5 pr-3">Lot</th>
                      <th className="pb-2.5 pr-3">วันหมดอายุ</th>
                      <th className="pb-2.5 text-right">คงเหลือ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {expiringBatches.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 pr-3 font-semibold text-[#042130]">
                          {b.products?.name ?? "-"}
                        </td>
                        <td className="py-3 pr-3 text-[#535862]">{b.lot_no}</td>
                        <td className="py-3 pr-3">
                          <Badge tone="danger">{formatThaiDate(b.expiry_date)}</Badge>
                        </td>
                        <td className="py-3 text-right font-semibold">
                          {b.qty_remaining} {b.products?.base_unit ?? ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหาชื่อยา, SKU..."
                className="pl-9"
              />
            </div>
          </CardHeader>

          <CardBody>
            {loading ? (
              <p className="py-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : filteredProducts.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">
                ไม่พบรายการสินค้า
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                      <th className="pb-2.5 pr-3">SKU / ชื่อ</th>
                      <th className="pb-2.5 pr-3">หมวด</th>
                      <th className="pb-2.5 pr-3">หน่วยแปลง</th>
                      {canSeeCostAndProfit && (
                        <th className="pb-2.5 pr-3 text-right">ทุน</th>
                      )}
                      <th className="pb-2.5 pr-3 text-right">ราคาขาย</th>
                      <th className="pb-2.5 pr-3 text-right">คงเหลือ</th>
                      <th className="pb-2.5 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {filteredProducts.map((p) => {
                      const isLow =
                        p.is_track_stock &&
                        Number(p.stock_qty) <= Number(p.reorder_point);
                      return (
                        <tr key={p.id}>
                          <td className="py-3 pr-3">
                            <button
                              type="button"
                              onClick={() => void openProductDetail(p)}
                              className="group text-left"
                            >
                              <p className="font-semibold text-[#042130] group-hover:text-[#0F766E] group-hover:underline">
                                {p.name}
                              </p>
                              <p className="text-xs text-[#666666]">
                                {p.sku}
                                {p.barcode ? ` · บาร์โค้ด ${p.barcode}` : ""}
                              </p>
                            </button>
                          </td>
                          <td className="py-3 pr-3">
                            <Badge tone="neutral">
                              {CATEGORY_LABEL[p.category] ?? p.category}
                            </Badge>
                          </td>
                          <td className="py-3 pr-3 text-xs text-[#535862]">
                            {p.pack_unit
                              ? `1 ${p.pack_unit} = ${p.conversion_rate} ${p.base_unit}`
                              : p.base_unit}
                          </td>
                          {canSeeCostAndProfit && (
                            <td className="py-3 pr-3 text-right text-xs text-[#666666]">
                              {formatCurrencyTHB(Number(p.cost_price))}
                            </td>
                          )}
                          <td className="py-3 pr-3 text-right font-semibold text-[#042130]">
                            {formatCurrencyTHB(Number(p.sell_price))}
                          </td>
                          <td className="py-3 pr-3 text-right">
                            {p.is_track_stock ? (
                              <Badge tone={isLow ? "danger" : "brand"}>
                                {p.stock_qty} {p.base_unit}
                              </Badge>
                            ) : (
                              <span className="text-xs text-[#666666]">บริการ</span>
                            )}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {p.is_track_stock && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setReceiveTarget(p)}
                                >
                                  <PackagePlus className="h-3.5 w-3.5" />
                                  รับเข้า
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`แก้ไข ${p.name}`}
                                onClick={() => openEditProduct(p)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              {canSeeCostAndProfit && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`ลบ ${p.name}`}
                                  onClick={() => setDeleteProdTarget(p)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-red-600" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {tab === "all" && products.length < totalProductsCount && (
                  <div className="mt-4 flex items-center justify-between border-t border-[#E5E5E5] pt-3 text-xs text-[#535862]">
                    <span>
                      แสดง {products.length} จากทั้งหมด {totalProductsCount} รายการ
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setVisibleLimit((v) => v + 50)}
                    >
                      โหลดเพิ่มเติม (+50)
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Modal: Product Detail & Stock Card */}
      {detailProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailProduct(null)}
        >
          <div
            className="sf-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E5E5] px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-[#042130]">
                    {detailProduct.name}
                  </h3>
                  <Badge tone="neutral">
                    {CATEGORY_LABEL[detailProduct.category] ?? detailProduct.category}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-[#535862]">
                  รหัส: {detailProduct.sku}
                  {detailProduct.barcode ? ` · บาร์โค้ด: ${detailProduct.barcode}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const target = detailProduct;
                    setDetailProduct(null);
                    openEditProduct(target);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  แก้ไข
                </Button>
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  aria-label="ปิดหน้าต่าง"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-5 overflow-y-auto p-6 text-xs sm:text-sm">
              {/* Summary Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#535862]">ราคาขาย</p>
                  <p className="mt-0.5 font-bold text-[#042130]">
                    {formatCurrencyTHB(Number(detailProduct.sell_price))}
                  </p>
                </div>
                {canSeeCostAndProfit && (
                  <div className="rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-3">
                    <p className="text-[11px] text-[#535862]">ราคาทุน</p>
                    <p className="mt-0.5 font-bold text-[#042130]">
                      {formatCurrencyTHB(Number(detailProduct.cost_price))}
                    </p>
                  </div>
                )}
                <div className="rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#535862]">คงเหลือ / จุดสั่งซื้อ</p>
                  <p className="mt-0.5 font-bold text-[#0F766E]">
                    {detailProduct.is_track_stock
                      ? `${detailProduct.stock_qty} ${detailProduct.base_unit} (ขั้นต่ำ ${detailProduct.reorder_point})`
                      : "บริการ (ไม่ตัดสต็อก)"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#535862]">หน่วยบรรจุ</p>
                  <p className="mt-0.5 font-semibold text-[#042130]">
                    {detailProduct.pack_unit
                      ? `1 ${detailProduct.pack_unit} = ${detailProduct.conversion_rate} ${detailProduct.base_unit}`
                      : detailProduct.base_unit}
                  </p>
                </div>
              </div>

              {detailProduct.default_usage_instruction && (
                <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2.5 text-xs text-[#042130]">
                  <span className="font-semibold">วิธีใช้เริ่มต้นบนฉลากยา: </span>
                  {detailProduct.default_usage_instruction}
                </div>
              )}

              {/* Batches (FEFO) */}
              {detailProduct.is_track_stock && (
                <div>
                  <h4 className="mb-2 text-xs font-bold text-[#042130]">
                    รายการล็อตและวันหมดอายุ (เรียงตัดล็อตใกล้หมดอายุก่อน)
                  </h4>
                  {loadingDetail ? (
                    <p className="py-4 text-center text-xs text-[#666666]">กำลังโหลด...</p>
                  ) : detailBatches.length === 0 ? (
                    <p className="rounded-xl border border-[#E5E5E5] py-4 text-center text-xs text-[#666666]">
                      ยังไม่มีข้อมูลล็อตคงเหลือ
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E5E5E5]">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E5E5E5] bg-[#F8FAFC] text-[#535862]">
                            <th className="px-3 py-2">เลขล็อต (Lot No.)</th>
                            <th className="px-3 py-2">วันหมดอายุ</th>
                            <th className="px-3 py-2 text-right">คงเหลือ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5]">
                          {detailBatches.map((b) => (
                            <tr key={b.id}>
                              <td className="px-3 py-2 font-semibold text-[#042130]">
                                {b.lot_no || "-"}
                              </td>
                              <td className="px-3 py-2 text-[#535862]">
                                {b.expiry_date ? formatThaiDate(b.expiry_date) : "-"}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-[#0F766E]">
                                {b.qty_remaining ?? 0} {detailProduct.base_unit}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Stock Card Movements */}
              <div>
                <h4 className="mb-2 text-xs font-bold text-[#042130]">
                  ประวัติความเคลื่อนไหวสต็อกล่าสุด (Stock Card)
                </h4>
                {loadingDetail ? (
                  <p className="py-4 text-center text-xs text-[#666666]">กำลังโหลด...</p>
                ) : detailMovements.length === 0 ? (
                  <p className="rounded-xl border border-[#E5E5E5] py-4 text-center text-xs text-[#666666]">
                    ยังไม่มีประวัติการเคลื่อนไหวสต็อก
                  </p>
                ) : (
                  <div className="divide-y divide-[#E5E5E5] rounded-xl border border-[#E5E5E5] text-xs">
                    {detailMovements.map((m) => {
                      const isPlus = Number(m.qty_change) > 0;
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#042130]">
                              {m.note || m.movement_type}
                            </p>
                            <p className="text-[11px] text-[#666666]">
                              {m.created_at ? formatThaiDate(m.created_at) : "-"}
                            </p>
                          </div>
                          <span
                            className={`font-bold tabular-nums ${
                              isPlus ? "text-[#0F766E]" : "text-red-700"
                            }`}
                          >
                            {isPlus ? `+${m.qty_change}` : m.qty_change}{" "}
                            {detailProduct.base_unit}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Product */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <h3 className="text-base font-bold text-[#042130]">
                แก้ไขข้อมูลยา / สินค้า / บริการ
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={handleSaveEditProduct}
              className="space-y-3.5 overflow-y-auto p-6"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">รหัสสินค้า (SKU) *</label>
                  <Input
                    required
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">บาร์โค้ด (ถ้ามี)</label>
                  <Input
                    value={editBarcode}
                    onChange={(e) => setEditBarcode(e.target.value)}
                    placeholder="สแกนหรือกรอกบาร์โค้ด"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ชื่อรายการ *</label>
                <Input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">หมวดหมู่</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as ProductCategory)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold"
                  >
                    {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">หน่วยย่อย *</label>
                  <Input
                    required
                    value={editBaseUnit}
                    onChange={(e) => setEditBaseUnit(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">จุดสั่งซื้อซ้ำ</label>
                  <Input
                    type="number"
                    min="0"
                    value={editReorderPoint}
                    onChange={(e) => setEditReorderPoint(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">หน่วยแพ็ค (ถ้ามี)</label>
                  <Input
                    value={editPackUnit}
                    onChange={(e) => setEditPackUnit(e.target.value)}
                    placeholder="เช่น แผง / กล่อง"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    อัตราแปลง (หน่วยย่อยต่อ 1 แพ็ค)
                  </label>
                  <Input
                    type="number"
                    min="1"
                    value={editConvRate}
                    onChange={(e) => setEditConvRate(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {canSeeCostAndProfit && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold">ราคาทุน (บาท)</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editCostPrice}
                      onChange={(e) => setEditCostPrice(e.target.value)}
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold">ราคาขาย (บาท) *</label>
                  <Input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={editSellPrice}
                    onChange={(e) => setEditSellPrice(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ระดับยา (ข.ย. 9/10/11)
                  </label>
                  <select
                    value={editDrugControlClass}
                    onChange={(e) =>
                      setEditDrugControlClass(
                        e.target.value as "general" | "dangerous" | "special_control"
                      )
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                  >
                    <option value="general">ยาทั่วไป (ข.ย.9)</option>
                    <option value="dangerous">ยาอันตราย (ข.ย.10)</option>
                    <option value="special_control">ยาควบคุมพิเศษ (ข.ย.11)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    เลขทะเบียนตำรับยา (อย.)
                  </label>
                  <Input
                    value={editFdaRegNo}
                    onChange={(e) => setEditFdaRegNo(e.target.value)}
                    placeholder="เช่น 1D 102/66"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  วิธีใช้เริ่มต้นบนฉลากยา
                </label>
                <Input
                  value={editUsageInst}
                  onChange={(e) => setEditUsageInst(e.target.value)}
                  placeholder="เช่น ป้อนครั้งละ 1 เม็ด วันละ 2 ครั้ง หลังอาหาร"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#042130]">
                <input
                  type="checkbox"
                  checked={editTrackStock}
                  onChange={(e) => setEditTrackStock(e.target.checked)}
                  className="h-4 w-4 accent-[#0F766E]"
                />
                ติดตามและตัดสต็อกอัตโนมัติ (นำติ๊กออกสำหรับค่าบริการ)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditTarget(null)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingEditProd}>
                  {savingEditProd ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Delete Product Confirm */}
      {deleteProdTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-sm rounded-2xl bg-white p-6">
            <h3 className="text-base font-bold text-[#042130]">ยืนยันลบรายการสินค้า</h3>
            <p className="mt-2 text-xs leading-relaxed text-[#535862]">
              ต้องการลบ{" "}
              <span className="font-semibold text-[#042130]">{deleteProdTarget.name}</span>{" "}
              ({deleteProdTarget.sku}) ออกจากคลังใช่หรือไม่?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteProdTarget(null)}
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                disabled={deletingProd}
                onClick={() => void handleDeleteProduct()}
                className="bg-red-600 border-red-600 hover:bg-red-700"
              >
                {deletingProd ? "กำลังลบ..." : "ยืนยันลบ"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Product */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <h3 className="text-base font-bold text-[#042130]">
                เพิ่มยา / สินค้า / บริการ
              </h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddProduct} className="space-y-3.5 p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">SKU *</label>
                  <Input
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="MED-002"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">หมวดหมู่</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ProductCategory)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                  >
                    {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ชื่อรายการ *</label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น Amoxicillin 250mg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">หน่วยย่อย</label>
                  <Input value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">หน่วยใหญ่</label>
                  <Input value={packUnit} onChange={(e) => setPackUnit(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">อัตราแปลง</label>
                  <Input
                    type="number"
                    min="1"
                    value={convRate}
                    onChange={(e) => setConvRate(e.target.value)}
                  />
                </div>
              </div>
              <div
                className={`grid gap-3 ${
                  canSeeCostAndProfit ? "grid-cols-3" : "grid-cols-2"
                }`}
              >
                {canSeeCostAndProfit && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold">ต้นทุน/หน่วย</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={costPrice}
                      onChange={(e) => setCostPrice(e.target.value)}
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold">ราคาขาย/หน่วย</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">จุดเตือนสต็อก</label>
                  <Input
                    type="number"
                    min="0"
                    value={reorderPoint}
                    onChange={(e) => setReorderPoint(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ระดับยา (ข.ย. 9/10/11)
                  </label>
                  <select
                    value={drugControlClass}
                    onChange={(e) =>
                      setDrugControlClass(
                        e.target.value as "general" | "dangerous" | "special_control"
                      )
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                  >
                    <option value="general">ยาทั่วไป (ข.ย.9)</option>
                    <option value="dangerous">ยาอันตราย (ข.ย.10)</option>
                    <option value="special_control">ยาควบคุมพิเศษ (ข.ย.11)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    เลขทะเบียนตำรับยา (อย.)
                  </label>
                  <Input
                    value={fdaRegNo}
                    onChange={(e) => setFdaRegNo(e.target.value)}
                    placeholder="เช่น 1D 102/66"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">วิธีใช้ยาเริ่มต้น</label>
                <Input
                  value={usageInst}
                  onChange={(e) => setUsageInst(e.target.value)}
                  placeholder="ทานครั้งละ 1 เม็ด วันละ 2 ครั้ง หลังอาหาร"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingProd}>
                  {savingProd ? "กำลังบันทึก..." : "บันทึก"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Receive Stock Batch */}
      {receiveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#042130]">รับสินค้าเข้าคลัง</h3>
                <p className="text-xs text-[#666666]">{receiveTarget.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setReceiveTarget(null)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleReceiveBatch} className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-semibold">เลข Lot *</label>
                <Input
                  required
                  value={lotNo}
                  onChange={(e) => setLotNo(e.target.value)}
                  placeholder="LOT-2026-01"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">วันหมดอายุ *</label>
                <Input
                  required
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  จำนวน ({receiveTarget.pack_unit || receiveTarget.base_unit})
                </label>
                <Input
                  required
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packQty}
                  onChange={(e) => setPackQty(e.target.value)}
                />
                <p className="mt-1 text-xs text-[#0F766E]">
                  เข้าคลังสุทธิ:{" "}
                  {Number(packQty || 0) * Number(receiveTarget.conversion_rate || 1)}{" "}
                  {receiveTarget.base_unit}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReceiveTarget(null)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingBatch}>
                  <Package className="h-4 w-4" />
                  {savingBatch ? "กำลังบันทึก..." : "ยืนยันรับเข้า"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
