"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRightLeft, Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import { formatThaiDate } from "@/lib/utils";
import type { Product, StockMovement } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface TransferDraftItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
}

interface TransferHistoryRow extends StockMovement {
  products?: Pick<Product, "name" | "sku" | "base_unit"> | null;
}

export function TransferPanel({
  products,
  onTransferred,
}: {
  products: Product[];
  onTransferred: () => Promise<void>;
}) {
  const { settings, branches, currentStaff, refreshQueueCounts } = useClinic();

  const [mode, setMode] = useState<"transfer_out" | "receive_hq">("transfer_out");
  const [fromBranch, setFromBranch] = useState(branches[0]?.name ?? "สาขาสำนักงานใหญ่");
  const [toBranch, setToBranch] = useState(branches[1]?.name ?? "สาขาปลายทาง");
  const [note, setNote] = useState("");

  const [selectedProdId, setSelectedProdId] = useState("");
  const [qty, setQty] = useState("1");
  const [draftItems, setDraftItems] = useState<TransferDraftItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [history, setHistory] = useState<TransferHistoryRow[]>([]);
  const [loadingHist, setLoadingHist] = useState(true);
  const [printSlip, setPrintSlip] = useState<{
    refNo: string;
    mode: "transfer_out" | "receive_hq";
    fromBranch: string;
    toBranch: string;
    date: string;
    staffName: string;
    note: string;
    items: TransferDraftItem[];
  } | null>(null);

  useEffect(() => {
    if (branches.length > 0 && !fromBranch) {
      setFromBranch(branches[0].name);
    }
    if (branches.length > 1 && toBranch === "สาขาปลายทาง") {
      setToBranch(branches[1].name);
    }
  }, [branches, fromBranch, toBranch]);

  const loadHistory = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoadingHist(false);
      return;
    }
    setLoadingHist(true);
    const { data, error } = await supabase
      .from("stock_movements")
      .select("*, products:product_id (name, sku, base_unit)")
      .eq("ref_type", "branch_transfer")
      .order("created_at", { ascending: false })
      .limit(40);
    if (!error) setHistory((data ?? []) as TransferHistoryRow[]);
    setLoadingHist(false);
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const trackableProducts = products.filter((p) => p.is_track_stock);

  function handleAddLine() {
    const prod = trackableProducts.find((p) => p.id === selectedProdId);
    const q = Math.max(1, Number(qty) || 1);
    if (!prod) return;

    setDraftItems((prev) => {
      const idx = prev.findIndex((d) => d.productId === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + q };
        return next;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          unit: prod.base_unit || "ชิ้น",
          quantity: q,
        },
      ];
    });
    setSelectedProdId("");
    setQty("1");
  }

  async function handleConfirmTransfer() {
    const supabase = getSupabaseClient();
    if (!supabase || draftItems.length === 0) return;

    setSubmitting(true);
    try {
      const today = new Date();
      const yyyymmdd = today.toISOString().slice(0, 10).replace(/-/g, "");
      const refNo = `${mode === "receive_hq" ? "RHQ" : "TRF"}-${yyyymmdd}-${String(
        Math.floor(100 + Math.random() * 899)
      )}`;

      for (const item of draftItems) {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) continue;

        const isReceive = mode === "receive_hq";
        const delta = isReceive ? item.quantity : -item.quantity;
        const nextQty = Number((Number(prod.stock_qty) + delta).toFixed(2));

        const { error: mvErr } = await supabase.from("stock_movements").insert({
          product_id: item.productId,
          batch_id: null,
          movement_type: isReceive ? "in" : "adjust",
          qty_change: delta,
          ref_type: "branch_transfer",
          ref_id: null,
          note: `${refNo} · ${isReceive ? "รับโอนจาก HQ" : "โอนออก"} (${fromBranch} → ${toBranch}) · โดย ${currentStaff.full_name}${note.trim() ? ` · ${note.trim()}` : ""}`,
        });
        if (mvErr) throw new Error(mvErr.message);

        await supabase
          .from("products")
          .update({ stock_qty: nextQty, updated_at: new Date().toISOString() })
          .eq("id", item.productId);
      }

      setPrintSlip({
        refNo,
        mode,
        fromBranch,
        toBranch,
        date: today.toISOString(),
        staffName: currentStaff.full_name,
        note: note.trim(),
        items: [...draftItems],
      });

      toast.success(
        `${mode === "receive_hq" ? "รับโอนจาก HQ" : "โอนสินค้าระหว่างสาขา"} ${refNo} เรียบร้อยแล้ว`
      );
      setDraftItems([]);
      setNote("");
      await Promise.all([loadHistory(), onTransferred(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกการโอนสินค้าไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="no-print grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Create Transfer / ReceiveHQ */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-[#0D9488]" />
              <h2 className="text-sm font-bold text-[#042130]">
                โอนสินค้าระหว่างสาขา / รับจากสำนักงานใหญ่
              </h2>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            {/* Mode Switch */}
            <div className="grid grid-cols-2 rounded-full border border-[#E5E5E5] bg-[#F6F9FA] p-1">
              <button
                type="button"
                onClick={() => setMode("transfer_out")}
                className={`min-h-[36px] rounded-full text-xs font-semibold transition-colors ${
                  mode === "transfer_out"
                    ? "bg-[#0F766E] text-white"
                    : "text-[#535862]"
                }`}
              >
                โอนออกต่างสาขา (-สต็อก)
              </button>
              <button
                type="button"
                onClick={() => setMode("receive_hq")}
                className={`min-h-[36px] rounded-full text-xs font-semibold transition-colors ${
                  mode === "receive_hq"
                    ? "bg-[#0F766E] text-white"
                    : "text-[#535862]"
                }`}
              >
                รับโอนจาก HQ (+สต็อก)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#042130]">
                  สาขาต้นทาง
                </label>
                {branches.length > 0 ? (
                  <select
                    value={fromBranch}
                    onChange={(e) => setFromBranch(e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.code} · {b.name}
                      </option>
                    ))}
                    <option value="คลังกลางสำนักงานใหญ่ (HQ)">
                      คลังกลางสำนักงานใหญ่ (HQ)
                    </option>
                  </select>
                ) : (
                  <Input
                    value={fromBranch}
                    onChange={(e) => setFromBranch(e.target.value)}
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#042130]">
                  สาขาปลายทาง
                </label>
                {branches.length > 0 ? (
                  <select
                    value={toBranch}
                    onChange={(e) => setToBranch(e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.code} · {b.name}
                      </option>
                    ))}
                    <option value="คลังกลางสำนักงานใหญ่ (HQ)">
                      คลังกลางสำนักงานใหญ่ (HQ)
                    </option>
                  </select>
                ) : (
                  <Input
                    value={toBranch}
                    onChange={(e) => setToBranch(e.target.value)}
                  />
                )}
              </div>
            </div>

            {/* Add Item Row */}
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 basis-[180px]">
                <label className="mb-1 block text-xs font-semibold text-[#042130]">
                  เลือกยา / สินค้า
                </label>
                <select
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs"
                >
                  <option value="">เลือกสินค้า...</option>
                  {trackableProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} · {p.name} (คงเหลือ {p.stock_qty} {p.base_unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-24">
                <label className="mb-1 block text-xs font-semibold text-[#042130]">
                  จำนวน
                </label>
                <Input
                  type="number"
                  min="1"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleAddLine}
                disabled={!selectedProdId}
              >
                <Plus className="h-4 w-4" />
                เพิ่ม
              </Button>
            </div>

            {/* Draft List */}
            {draftItems.length > 0 && (
              <div className="divide-y divide-[#E5E5E5] rounded-xl border border-[#E5E5E5]">
                {draftItems.map((it) => (
                  <div
                    key={it.productId}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#042130]">{it.name}</p>
                      <p className="text-[11px] text-[#666666]">{it.sku}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="brand">
                        {mode === "receive_hq" ? "+" : "-"}
                        {it.quantity} {it.unit}
                      </Badge>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) =>
                            prev.filter((d) => d.productId !== it.productId)
                          )
                        }
                        className="text-[#666666] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                หมายเหตุ / เลขใบส่งของ
              </label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น ส่งรอบบ่าย รถคลินิก..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {printSlip ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.print()}
                >
                  <Printer className="h-3.5 w-3.5" />
                  พิมพ์ใบโอนล่าสุด ({printSlip.refNo})
                </Button>
              ) : (
                <span className="text-xs text-[#666666]">
                  ผู้ทำรายการ: {currentStaff.full_name}
                </span>
              )}
              <Button
                type="button"
                disabled={submitting || draftItems.length === 0}
                onClick={() => void handleConfirmTransfer()}
              >
                {submitting ? "กำลังบันทึก..." : "ยืนยันโอนสต็อก"}
              </Button>
            </div>
          </CardBody>
        </Card>

        {/* Right: Transfer History */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <h2 className="text-sm font-bold text-[#042130]">
              ประวัติโอนสินค้าระหว่างสาขาล่าสุด ({history.length})
            </h2>
          </CardHeader>
          <CardBody>
            {loadingHist ? (
              <p className="py-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : history.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#666666]">
                ยังไม่มีประวัติการโอนสินค้าระหว่างสาขา
              </p>
            ) : (
              <div className="max-h-[420px] divide-y divide-[#E5E5E5] overflow-y-auto">
                {history.map((row) => (
                  <div key={row.id} className="py-2.5 text-xs first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#042130]">
                        {row.products?.name ?? "-"} ({row.products?.sku ?? "-"})
                      </span>
                      <Badge tone={Number(row.qty_change) > 0 ? "brand" : "neutral"}>
                        {Number(row.qty_change) > 0 ? "+" : ""}
                        {row.qty_change} {row.products?.base_unit ?? ""}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#535862]">
                      {row.note || "-"}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#94A3B8]">
                      {formatThaiDate(row.created_at)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Printable A4 Branch Transfer Slip */}
      {printSlip && (
        <div className="hidden print:block">
          <div className="mx-auto max-w-[190mm] border border-black p-6 text-black">
            <div className="flex items-start justify-between border-b border-black pb-3">
              <div className="flex items-center gap-3">
                {settings.logo_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={settings.logo_url}
                    alt={settings.clinic_name}
                    className="h-12 w-12 object-contain"
                  />
                )}
                <div>
                  <p className="text-base font-bold">{settings.clinic_name}</p>
                  <p className="text-xs">
                    {printSlip.mode === "receive_hq"
                      ? "ใบรับโอนสินค้าจากสำนักงานใหญ่ (ReceiveHQ)"
                      : "ใบโอนสินค้าระหว่างสาขา (Stock Transfer Slip)"}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs">
                <p className="font-bold">เลขที่: {printSlip.refNo}</p>
                <p>วันที่: {formatThaiDate(printSlip.date)}</p>
              </div>
            </div>

            <div className="my-3 grid grid-cols-2 gap-4 text-xs">
              <p>
                <strong>สาขาต้นทาง:</strong> {printSlip.fromBranch}
              </p>
              <p>
                <strong>สาขาปลายทาง:</strong> {printSlip.toBranch}
              </p>
            </div>

            <table className="mt-3 w-full border-collapse border border-black text-xs">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-black px-2 py-1.5 text-left">ลำดับ</th>
                  <th className="border border-black px-2 py-1.5 text-left">รหัส SKU</th>
                  <th className="border border-black px-2 py-1.5 text-left">รายการสินค้า</th>
                  <th className="border border-black px-2 py-1.5 text-right">จำนวน</th>
                </tr>
              </thead>
              <tbody>
                {printSlip.items.map((it, idx) => (
                  <tr key={it.productId}>
                    <td className="border border-black px-2 py-1.5">{idx + 1}</td>
                    <td className="border border-black px-2 py-1.5">{it.sku}</td>
                    <td className="border border-black px-2 py-1.5">{it.name}</td>
                    <td className="border border-black px-2 py-1.5 text-right font-bold">
                      {it.quantity} {it.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {printSlip.note && (
              <p className="mt-3 text-xs">
                <strong>หมายเหตุ:</strong> {printSlip.note}
              </p>
            )}

            <div className="mt-12 grid grid-cols-2 gap-8 text-center text-xs">
              <div>
                <p>ลงชื่อ ..........................................</p>
                <p className="mt-1">ผู้ส่งมอบ ({printSlip.staffName})</p>
              </div>
              <div>
                <p>ลงชื่อ ..........................................</p>
                <p className="mt-1">ผู้รับสินค้าปลายทาง</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
