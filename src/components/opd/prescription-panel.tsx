"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Layers,
  Pill,
  Plus,
  Printer,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import { evaluateDrugSafety } from "@/lib/drug-safety";
import { formatCurrencyTHB, formatThaiDate } from "@/lib/utils";
import type { PetSpecies, Product, TreatmentBundle, VisitItem } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface PrescriptionPanelProps {
  visitId: string;
  visitNo: string;
  visitStatus: string;
  petName: string;
  petHn: string;
  petSpecies?: PetSpecies | string | null;
  petBreed?: string | null;
  petWeightKg?: number | null;
  petAllergies?: string | null;
  ownerName: string;
  passportToken?: string | null;
  onSentToBilling: () => Promise<void>;
  onApplyBundleSoap?: (bundle: TreatmentBundle) => void;
}

export function PrescriptionPanel({
  visitId,
  visitNo,
  visitStatus,
  petName,
  petHn,
  petSpecies,
  petBreed,
  petWeightKg,
  petAllergies,
  ownerName,
  passportToken,
  onSentToBilling,
  onApplyBundleSoap,
}: PrescriptionPanelProps) {
  const router = useRouter();
  const { settings } = useClinic();
  const [products, setProducts] = useState<Product[]>([]);
  const [bundles, setBundles] = useState<TreatmentBundle[]>([]);
  const [items, setItems] = useState<VisitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);

  // Add-item form state
  const [selectedProductId, setSelectedProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [usageInstruction, setUsageInstruction] = useState("");
  const [dosageNote, setDosageNote] = useState("");

  // Dose Calculator state
  const [showDoseCalc, setShowDoseCalc] = useState(false);
  const [calcWeight, setCalcWeight] = useState(
    petWeightKg != null ? String(petWeightKg) : ""
  );
  const [calcDoseMgKg, setCalcDoseMgKg] = useState("10");
  const [calcStrength, setCalcStrength] = useState("250");
  const [calcDays, setCalcDays] = useState("5");
  const [calcFreqPerDay, setCalcFreqPerDay] = useState("2");

  // Allergy conflict confirmation modal
  const [allergyWarningProduct, setAllergyWarningProduct] = useState<Product | null>(
    null
  );

  // Bundle selector
  const [selectedBundleId, setSelectedBundleId] = useState("");
  const [applyingBundle, setApplyingBundle] = useState(false);

  // Drug label print targets (single or batch all labels in 1 click)
  type LabelPresetId = "a4_grid" | "80x50" | "70x40" | "60x40" | "50x30";
  const LABEL_PRESET_KEY = "zervy_vet_label_preset_v1";
  const LABEL_PRESETS: Record<
    LabelPresetId,
    { label: string; wMm: number; hMm: number; thermal: boolean; showQr: boolean; compact: boolean }
  > = {
    a4_grid: {
      label: "A4 รวมทุกดวงหน้าเดียว (2 คอลัมน์)",
      wMm: 86,
      hMm: 50,
      thermal: false,
      showQr: true,
      compact: false,
    },
    "80x50": {
      label: "80 × 50 mm (เครื่องปริ้น Label มาตรฐาน)",
      wMm: 80,
      hMm: 50,
      thermal: true,
      showQr: true,
      compact: false,
    },
    "70x40": {
      label: "70 × 40 mm (Label กลาง)",
      wMm: 70,
      hMm: 40,
      thermal: true,
      showQr: true,
      compact: true,
    },
    "60x40": {
      label: "60 × 40 mm (Label เล็ก)",
      wMm: 60,
      hMm: 40,
      thermal: true,
      showQr: false,
      compact: true,
    },
    "50x30": {
      label: "50 × 30 mm (Label ซองยาจิ๋ว)",
      wMm: 50,
      hMm: 30,
      thermal: true,
      showQr: false,
      compact: true,
    },
  };

  const [printLabelItems, setPrintLabelItems] = useState<VisitItem[]>([]);
  const [labelPreviewOpen, setLabelPreviewOpen] = useState(false);
  const [labelPreset, setLabelPreset] = useState<LabelPresetId>("80x50");
  const [labelQrUrl, setLabelQrUrl] = useState<string>("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(LABEL_PRESET_KEY) as LabelPresetId | null;
    if (saved && saved in LABEL_PRESETS) {
      setLabelPreset(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateLabelPreset(next: LabelPresetId) {
    setLabelPreset(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LABEL_PRESET_KEY, next);
    }
  }

  useEffect(() => {
    if (typeof window === "undefined" || !petHn || petHn === "-") {
      setLabelQrUrl("");
      return;
    }
    const url = `${window.location.origin}/portal/${encodeURIComponent(petHn)}${
      passportToken ? `?k=${encodeURIComponent(passportToken)}` : ""
    }`;
    void QRCode.toDataURL(url, {
      width: 96,
      margin: 0,
      color: { dark: "#000000", light: "#FFFFFF" },
    })
      .then(setLabelQrUrl)
      .catch(() => setLabelQrUrl(""));
  }, [petHn, passportToken]);

  useEffect(() => {
    if (petWeightKg != null) setCalcWeight(String(petWeightKg));
  }, [petWeightKg]);

  const loadData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const [prodRes, itemRes, bundleRes] = await Promise.all([
      supabase.from("products").select("*").order("name", { ascending: true }),
      supabase
        .from("visit_items")
        .select("*")
        .eq("visit_id", visitId)
        .order("created_at", { ascending: true }),
      supabase
        .from("treatment_bundles")
        .select("*")
        .order("name", { ascending: true }),
    ]);

    if (!prodRes.error) setProducts((prodRes.data ?? []) as Product[]);
    if (!itemRes.error) setItems((itemRes.data ?? []) as VisitItem[]);
    if (!bundleRes.error) setBundles((bundleRes.data ?? []) as TreatmentBundle[]);
    setLoading(false);
  }, [visitId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleSelectProduct(productId: string) {
    setSelectedProductId(productId);
    const found = products.find((p) => p.id === productId);
    if (found) {
      setUsageInstruction(found.default_usage_instruction ?? "");
    } else {
      setUsageInstruction("");
    }
  }

  function hasAllergyConflict(productName: string): boolean {
    if (!petAllergies?.trim()) return false;
    const allergyTokens = petAllergies
      .toLowerCase()
      .split(/[,/\s]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);
    const lowerDrug = productName.toLowerCase();
    return allergyTokens.some((tok) => lowerDrug.includes(tok));
  }

  async function commitAddProduct(product: Product) {
    const supabase = getSupabaseClient();
    const qty = Number(quantity);
    if (!supabase || !qty || qty <= 0) return;

    setAdding(true);
    try {
      const unitPrice = Number(product.sell_price ?? 0);
      const totalPrice = Number((unitPrice * qty).toFixed(2));

      const { data, error } = await supabase
        .from("visit_items")
        .insert({
          visit_id: visitId,
          product_id: product.id,
          item_name: product.name,
          category: product.category,
          quantity: qty,
          unit: product.base_unit,
          unit_price: unitPrice,
          discount_amount: 0,
          total_price: totalPrice,
          usage_instruction: usageInstruction.trim() || null,
          dosage_note: dosageNote.trim() || null,
        })
        .select()
        .single();

      if (error) throw new Error(error.message);
      if (data) {
        setItems((prev) => [...prev, data as VisitItem]);
      }

      setSelectedProductId("");
      setQuantity("1");
      setUsageInstruction("");
      setDosageNote("");
      toast.success(`เพิ่ม ${product.name} ลงรายการแล้ว`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เพิ่มรายการไม่สำเร็จ");
    } finally {
      setAdding(false);
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    const product = products.find((p) => p.id === selectedProductId);
    const qty = Number(quantity);

    if (!product || !qty || qty <= 0) {
      toast.error("กรุณาเลือกยา/บริการและระบุจำนวนที่ถูกต้อง");
      return;
    }

    if (hasAllergyConflict(product.name)) {
      setAllergyWarningProduct(product);
      return;
    }

    await commitAddProduct(product);
  }

  async function handleApplyBundle() {
    const supabase = getSupabaseClient();
    const bundle = bundles.find((b) => b.id === selectedBundleId);
    if (!supabase || !bundle) return;

    setApplyingBundle(true);
    try {
      const rows = (bundle.items_json ?? []).map((it) => {
        const matchedProd = products.find(
          (p) => p.name.toLowerCase() === it.item_name.toLowerCase()
        );
        return {
          visit_id: visitId,
          product_id: matchedProd?.id ?? null,
          item_name: it.item_name,
          category: it.category,
          quantity: it.quantity,
          unit: it.unit,
          unit_price: it.unit_price,
          discount_amount: 0,
          total_price: Number((it.quantity * it.unit_price).toFixed(2)),
          usage_instruction: it.usage_instruction ?? null,
        };
      });

      if (rows.length > 0) {
        const { error } = await supabase.from("visit_items").insert(rows);
        if (error) throw new Error(error.message);
      }

      if (onApplyBundleSoap) {
        onApplyBundleSoap(bundle);
      }

      toast.success(`ดึงชุดรักษา "${bundle.name}" (${rows.length} รายการ) แล้ว`);
      setSelectedBundleId("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ดึงชุดรักษาไม่สำเร็จ");
    } finally {
      setApplyingBundle(false);
    }
  }

  function applyCalculatedDose() {
    const w = Number(calcWeight);
    const mgKg = Number(calcDoseMgKg);
    const strength = Number(calcStrength);
    const days = Number(calcDays) || 1;
    const freq = Number(calcFreqPerDay) || 1;

    if (!w || !mgKg || !strength) {
      toast.error("กรุณากรอกน้ำหนัก โดส (mg/kg) และความเข้มข้นยา");
      return;
    }

    const perDoseUnit = Number(((w * mgKg) / strength).toFixed(2));
    const totalUnits = Number((perDoseUnit * freq * days).toFixed(2));

    setQuantity(String(Math.max(0.05, totalUnits)));
    setUsageInstruction(
      `ให้ครั้งละ ${perDoseUnit} หน่วย วันละ ${freq} ครั้ง ต่อเนื่อง ${days} วัน`
    );
    setDosageNote(`คำนวณจาก ${w} กก. x ${mgKg} mg/kg (${strength} mg/หน่วย)`);
    toast.success(`คำนวณโดสแล้ว: ${perDoseUnit}/ครั้ง (รวม ${totalUnits})`);
  }

  async function handleRemoveItem(id: string) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error } = await supabase.from("visit_items").delete().eq("id", id);
    if (error) {
      toast.error("ลบรายการไม่สำเร็จ");
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.success("ลบรายการแล้ว");
  }

  function handlePrintLabel(item: VisitItem) {
    setPrintLabelItems([item]);
    setLabelPreviewOpen(true);
  }

  const labelableItems = items.filter(
    (it) =>
      it.category === "medicine" ||
      it.category === "vaccine" ||
      it.category === "supply" ||
      Boolean(it.usage_instruction?.trim())
  );
  const batchTargets = labelableItems.length > 0 ? labelableItems : items;

  function handlePrintAllLabels() {
    if (batchTargets.length === 0) {
      toast.info("ยังไม่มีรายการสำหรับพิมพ์ฉลากยา");
      return;
    }
    setPrintLabelItems(batchTargets);
    setLabelPreviewOpen(true);
  }

  const activePreset = LABEL_PRESETS[labelPreset];

  async function handleSendToBilling() {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSending(true);
    try {
      const { error } = await supabase
        .from("visits")
        .update({
          status: "ready_for_payment",
          updated_at: new Date().toISOString(),
        })
        .eq("id", visitId);

      if (error) throw new Error(error.message);
      toast.success(`ส่งเคส ${visitNo} ไปหน้าการเงินแล้ว`, {
        action: {
          label: "ไปเก็บเงินเลย",
          onClick: () => router.push("/billing"),
        },
      });
      await onSentToBilling();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งหน้าการเงินไม่สำเร็จ");
    } finally {
      setSending(false);
    }
  }

  const subtotal = items.reduce((sum, item) => sum + Number(item.total_price ?? 0), 0);
  const isBilled = visitStatus === "billed";
  const isReadyForPayment = visitStatus === "ready_for_payment";

  const selectedProductObj = products.find((p) => p.id === selectedProductId);
  const drugSafetyAlerts = useMemo(
    () =>
      evaluateDrugSafety({
        itemNames: [
          ...items.map((it) => it.item_name),
          ...(selectedProductObj ? [selectedProductObj.name] : []),
        ],
        species: petSpecies,
        breed: petBreed,
        weightKg: petWeightKg,
        allergies: petAllergies,
      }),
    [items, selectedProductObj, petSpecies, petBreed, petWeightKg, petAllergies]
  );

  return (
    <>
      <Card className="no-print">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Pill className="h-4 w-4 text-[#0D9488]" />
            <h3 className="text-sm font-bold text-[#042130]">
              สั่งจ่ายยาและบริการ ({items.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {batchTargets.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePrintAllLabels}
                title="พิมพ์ฉลากยา 80x50mm ต่อเนื่องรวดเดียวทุกซอง"
              >
                <Printer className="h-3.5 w-3.5 text-[#0D9488]" />
                พิมพ์ฉลากทั้งหมด ({batchTargets.length})
              </Button>
            )}
            {!isBilled && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowDoseCalc((v) => !v)}
              >
                <Calculator className="h-3.5 w-3.5" />
                คำนวณโดส mg/kg
              </Button>
            )}
            <span className="text-sm font-bold text-[#0F766E]">
              รวม {formatCurrencyTHB(subtotal)}
            </span>
          </div>
        </CardHeader>

        <CardBody className="space-y-4">
          {/* 1-Click Treatment Bundle Selector */}
          {!isBilled && bundles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#99F6E4] bg-[#F6F9FA] p-3">
              <Layers className="h-4 w-4 shrink-0 text-[#0D9488]" />
              <select
                value={selectedBundleId}
                onChange={(e) => setSelectedBundleId(e.target.value)}
                className="min-h-[40px] flex-1 rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs sm:text-sm"
              >
                <option value="">เลือกชุดรักษา...</option>
                {bundles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({(b.items_json ?? []).length} รายการ)
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                disabled={!selectedBundleId || applyingBundle}
                onClick={() => void handleApplyBundle()}
              >
                {applyingBundle ? "กำลังดึง..." : "ดึงชุดรักษา"}
              </Button>
            </div>
          )}

          {/* Dose Calculator Drawer */}
          {showDoseCalc && !isBilled && (
            <div className="space-y-3 rounded-xl border border-[#0D9488] bg-[#F6F9FA] p-4">
              <p className="text-xs font-bold text-[#0F766E]">
                คำนวณโดสยาตามน้ำหนักตัว
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">
                    น้ำหนัก (กก.)
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    value={calcWeight}
                    onChange={(e) => setCalcWeight(e.target.value)}
                    placeholder="4.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">
                    โดส (mg/kg)
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    value={calcDoseMgKg}
                    onChange={(e) => setCalcDoseMgKg(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">
                    ความเข้มข้น (mg/หน่วย)
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    value={calcStrength}
                    onChange={(e) => setCalcStrength(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">
                    ครั้ง/วัน
                  </label>
                  <Input
                    type="number"
                    min="1"
                    value={calcFreqPerDay}
                    onChange={(e) => setCalcFreqPerDay(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">
                    จำนวนวัน
                  </label>
                  <Input
                    type="number"
                    min="1"
                    value={calcDays}
                    onChange={(e) => setCalcDays(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="button" size="sm" onClick={applyCalculatedDose}>
                  นำค่าลงช่องสั่งจ่ายยา
                </Button>
              </div>
            </div>
          )}

          {/* Add Medicine / Service Form */}
          {!isBilled && (
            <form
              onSubmit={handleAddItem}
              className="space-y-3 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label className="mb-1 block text-xs font-semibold text-[#042130]">
                    ยา / เวชภัณฑ์ / บริการ
                  </label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
                  >
                    <option value="">เลือกรายการ...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatCurrencyTHB(Number(p.sell_price))} / {p.base_unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-semibold text-[#042130]">
                    จำนวน
                  </label>
                  <Input
                    type="number"
                    step="0.05"
                    min="0.05"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="เช่น 0.5"
                  />
                </div>

                <div className="flex items-end sm:col-span-2">
                  <Button
                    type="submit"
                    disabled={adding || !selectedProductId}
                    className="w-full"
                  >
                    <Plus className="h-4 w-4" />
                    เพิ่ม
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#042130]">
                    วิธีใช้บนฉลากยา
                  </label>
                  <Input
                    value={usageInstruction}
                    onChange={(e) => setUsageInstruction(e.target.value)}
                    placeholder="เช่น ทานครั้งละ 0.5 cc วันละ 2 ครั้ง หลังอาหาร"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#042130]">
                    หมายเหตุเพิ่มเติม
                  </label>
                  <Input
                    value={dosageNote}
                    onChange={(e) => setDosageNote(e.target.value)}
                    placeholder="เช่น ทานต่อเนื่องจนยาหมด"
                  />
                </div>
              </div>
            </form>
          )}

          {/* Items Table */}
          {/* Live Veterinary Drug Safety / Interaction Alerts */}
          {drugSafetyAlerts.length > 0 && (
            <div className="space-y-2" role="alert">
              {drugSafetyAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                    alert.severity === "critical"
                      ? "border-red-300 bg-red-50 text-red-900"
                      : "border-amber-300 bg-amber-50 text-amber-900"
                  }`}
                >
                  <ShieldAlert
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      alert.severity === "critical" ? "text-red-600" : "text-amber-600"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-bold">{alert.title}</p>
                    <p className="mt-0.5 opacity-90">{alert.detail}</p>
                    {alert.matchedItems.length > 0 && (
                      <p className="mt-1 font-mono text-[11px] opacity-80">
                        รายการที่เกี่ยวข้อง: {alert.matchedItems.join(" + ")}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {loading ? (
            <p className="py-4 text-center text-xs text-[#666666]">กำลังโหลด...</p>
          ) : items.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#666666]">
              ยังไม่มีรายการยาหรือบริการในเคสนี้
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                    <th className="pb-2.5 pr-3 font-semibold">รายการ</th>
                    <th className="pb-2.5 pr-3 font-semibold">จำนวน</th>
                    <th className="pb-2.5 pr-3 font-semibold text-right">รวม</th>
                    <th className="pb-2.5 font-semibold text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5]">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#042130]">
                          {item.item_name}
                        </p>
                        {item.usage_instruction && (
                          <p className="text-xs text-[#535862]">
                            {item.usage_instruction}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-[#535862]">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-right font-semibold text-[#042130]">
                        {formatCurrencyTHB(Number(item.total_price))}
                      </td>
                      <td className="py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handlePrintLabel(item)}
                            title="พิมพ์ฉลากยา 80x50mm"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            ฉลากยา
                          </Button>
                          {!isBilled && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => void handleRemoveItem(item.id)}
                              aria-label="ลบรายการ"
                              className="h-9 w-9 text-red-600 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer Action: Send to Billing */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E5E5] pt-4">
            <div>
              {isReadyForPayment && (
                <Badge tone="brand">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  ส่งหน้าการเงินแล้ว
                </Badge>
              )}
              {isBilled && <Badge tone="neutral">ชำระเงินแล้ว</Badge>}
            </div>

            {!isBilled && (
              <Button
                type="button"
                variant="navy"
                disabled={sending || items.length === 0}
                onClick={() => void handleSendToBilling()}
              >
                <Send className="h-4 w-4" />
                {sending ? "กำลังส่ง..." : "ส่งหน้าการเงิน"}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Allergy Pop-up Warning Modal */}
      {allergyWarningProduct && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/65 p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl border-2 border-red-500 bg-white p-6">
            <div className="flex items-start gap-3 text-red-700">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" />
              <div>
                <h4 className="text-base font-bold">
                  แจ้งเตือนประวัติแพ้ยา!
                </h4>
                <p className="mt-1 text-sm text-[#101314]">
                  สัตว์ป่วย <strong>{petName}</strong> มีประวัติแพ้ยา:{" "}
                  <strong className="text-red-700">{petAllergies}</strong>
                </p>
                <p className="mt-1 text-xs text-[#535862]">
                  รายการที่กำลังสั่งจ่าย: {allergyWarningProduct.name}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAllergyWarningProduct(null)}
              >
                ยกเลิกการสั่งยา
              </Button>
              <Button
                type="button"
                variant="navy"
                onClick={async () => {
                  const target = allergyWarningProduct;
                  setAllergyWarningProduct(null);
                  await commitAddProduct(target);
                }}
              >
                ยืนยันสั่งจ่ายโดยสัตวแพทย์
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic @page CSS so Thermal Label printers get exact roll size with zero margin, while A4 packs all stickers on 1 sheet */}
      {printLabelItems.length > 0 && labelPreviewOpen && (
        <style>{`
          @media print {
            @page {
              size: ${activePreset.thermal ? `${activePreset.wMm}mm ${activePreset.hMm}mm` : "A4 portrait"};
              margin: ${activePreset.thermal ? "0mm" : "8mm"};
            }
          }
        `}</style>
      )}

      {/* Label Preview & Printer Size Selector Modal */}
      {labelPreviewOpen && printLabelItems.length > 0 && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ตัวอย่างก่อนพิมพ์ฉลากยา"
        >
          <div className="sf-card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] px-5 py-3.5">
              <div>
                <h4 className="text-sm font-bold text-[#042130]">
                  พิมพ์ฉลากยา ({printLabelItems.length} ดวง)
                </h4>
                <p className="text-xs text-[#535862]">
                  {activePreset.thermal
                    ? `ขนาดเครื่องปริ้นสติ๊กเกอร์ ${activePreset.wMm} × ${activePreset.hMm} mm (ขอบ 0 mm · 1 ดวงต่อ 1 แผ่น)`
                    : "จัดเรียง 2 คอลัมน์รวมทุกดวงในกระดาษ A4 แผ่นเดียว"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLabelPreviewOpen(false)}
                className="rounded-lg border border-[#CCCCCC] px-3 py-1.5 text-xs font-semibold text-[#535862] hover:bg-[#F6F9FA]"
              >
                ปิด
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-[#E5E5E5] bg-[#F6F9FA] px-5 py-3">
              <span className="text-xs font-semibold text-[#042130]">ขนาดกระดาษ:</span>
              {(Object.keys(LABEL_PRESETS) as LabelPresetId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => updateLabelPreset(pid)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    labelPreset === pid
                      ? "bg-[#0F766E] text-white"
                      : "border border-[#CBD5E1] bg-white text-[#042130] hover:border-[#0D9488]"
                  }`}
                >
                  {LABEL_PRESETS[pid].label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto bg-[#E2E8F0] p-5">
              <div
                className={
                  activePreset.thermal
                    ? "flex flex-col items-center gap-4"
                    : "mx-auto grid max-w-[190mm] grid-cols-1 gap-4 rounded-lg bg-white p-4 shadow sm:grid-cols-2"
                }
              >
                {printLabelItems.map((labelItem, idx) => (
                  <div
                    key={`preview-${labelItem.id}-${idx}`}
                    style={{
                      width: activePreset.thermal ? `${activePreset.wMm}mm` : "100%",
                      height: `${activePreset.hMm}mm`,
                    }}
                    className="flex flex-col justify-between overflow-hidden rounded border border-black bg-white p-2 text-black shadow-sm"
                  >
                    <div className="border-b border-black pb-0.5">
                      <div
                        className={`flex items-center justify-between font-bold ${
                          activePreset.compact ? "text-[8px]" : "text-[10px]"
                        }`}
                      >
                        <span className="truncate">
                          {settings.clinic_name || "Zervy Vet"} · ฉลากยา
                          {printLabelItems.length > 1
                            ? ` (${idx + 1}/${printLabelItems.length})`
                            : ""}
                        </span>
                        <span className="shrink-0 pl-1">{formatThaiDate(new Date())}</span>
                      </div>
                      <p
                        className={`truncate font-bold ${
                          activePreset.compact ? "text-[9px]" : "text-[11px]"
                        }`}
                      >
                        {petName} ({petHn}) · {ownerName}
                      </p>
                    </div>

                    <div className="my-0.5 flex min-h-0 flex-1 items-center justify-between gap-1.5">
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <p
                          className={`font-bold leading-tight ${
                            activePreset.compact ? "text-[10px]" : "text-[12px]"
                          }`}
                        >
                          {labelItem.item_name} ({labelItem.quantity} {labelItem.unit})
                        </p>
                        <p
                          className={`mt-0.5 leading-snug ${
                            activePreset.compact ? "text-[9px]" : "text-[11px]"
                          }`}
                        >
                          {labelItem.usage_instruction || "ใช้ตามสัตวแพทย์สั่ง"}
                        </p>
                        {labelItem.dosage_note && !activePreset.compact && (
                          <p className="mt-0.5 text-[9.5px]">{labelItem.dosage_note}</p>
                        )}
                      </div>
                      {activePreset.showQr && labelQrUrl && (
                        <div className="flex shrink-0 flex-col items-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={labelQrUrl}
                            alt={`QR ${petHn}`}
                            className={
                              activePreset.compact
                                ? "h-[11mm] w-[11mm] object-contain"
                                : "h-[14mm] w-[14mm] object-contain"
                            }
                          />
                          {!activePreset.compact && (
                            <span className="mt-0.5 text-[6px] font-semibold">
                              สแกนดูประวัติ
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div
                      className={`truncate border-t border-black pt-0.5 ${
                        activePreset.compact ? "text-[7px]" : "text-[8.5px]"
                      }`}
                    >
                      เคส {visitNo} · เก็บให้พ้นมือเด็กและแสงแดด
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] bg-white px-5 py-3">
              <p className="text-[11px] text-[#535862]">
                ทิป: ตอนหน้าพิมพ์เด้ง ให้ตั้ง <strong>Margins = None</strong> และปิด Headers/Footers
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setLabelPreviewOpen(false)}
                >
                  ยกเลิก
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    window.print();
                  }}
                >
                  <Printer className="h-4 w-4" />
                  สั่งพิมพ์ ({printLabelItems.length} ดวง)
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Drug Labels (Thermal roll OR A4 single-page 2-col grid) */}
      {printLabelItems.length > 0 && labelPreviewOpen && (
        <div
          className={`print-drug-label hidden print:block ${
            activePreset.thermal ? "" : "a4-grid"
          }`}
        >
          {printLabelItems.map((labelItem, idx) => (
            <div
              key={`${labelItem.id}-${idx}`}
              style={{
                width: activePreset.thermal ? `${activePreset.wMm}mm` : "100%",
                height: `${activePreset.hMm}mm`,
                padding: activePreset.compact ? "1.5mm 2mm" : "2.5mm 3mm",
              }}
              className={`print-sticker-page flex flex-col justify-between border border-black text-black ${
                activePreset.thermal ? "thermal" : ""
              }`}
            >
              <div className="border-b border-black pb-0.5">
                <div
                  className={`flex items-center justify-between font-bold ${
                    activePreset.compact ? "text-[8px]" : "text-[10px]"
                  }`}
                >
                  <span className="truncate">
                    {settings.clinic_name || "Zervy Vet"} · ฉลากยา
                    {printLabelItems.length > 1
                      ? ` (${idx + 1}/${printLabelItems.length})`
                      : ""}
                  </span>
                  <span className="shrink-0 pl-1">{formatThaiDate(new Date())}</span>
                </div>
                <p
                  className={`truncate font-bold ${
                    activePreset.compact ? "text-[9px]" : "text-[11px]"
                  }`}
                >
                  {petName} ({petHn}) · {ownerName}
                </p>
              </div>

              <div className="my-0.5 flex min-h-0 flex-1 items-center justify-between gap-1.5">
                <div className="min-w-0 flex-1 overflow-hidden">
                  <p
                    className={`font-bold leading-tight ${
                      activePreset.compact ? "text-[10px]" : "text-[12px]"
                    }`}
                  >
                    {labelItem.item_name} ({labelItem.quantity} {labelItem.unit})
                  </p>
                  <p
                    className={`mt-0.5 leading-snug ${
                      activePreset.compact ? "text-[9px]" : "text-[11px]"
                    }`}
                  >
                    {labelItem.usage_instruction || "ใช้ตามสัตวแพทย์สั่ง"}
                  </p>
                  {labelItem.dosage_note && !activePreset.compact && (
                    <p className="mt-0.5 text-[9.5px]">{labelItem.dosage_note}</p>
                  )}
                </div>
                {activePreset.showQr && labelQrUrl && (
                  <div className="flex shrink-0 flex-col items-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={labelQrUrl}
                      alt={`QR ${petHn}`}
                      className={
                        activePreset.compact
                          ? "h-[11mm] w-[11mm] object-contain"
                          : "h-[14mm] w-[14mm] object-contain"
                      }
                    />
                    {!activePreset.compact && (
                      <span className="mt-0.5 text-[6px] font-semibold">
                        สแกนดูประวัติ
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div
                className={`truncate border-t border-black pt-0.5 ${
                  activePreset.compact ? "text-[7px]" : "text-[8.5px]"
                }`}
              >
                เคส {visitNo} · เก็บให้พ้นมือเด็กและแสงแดด
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
