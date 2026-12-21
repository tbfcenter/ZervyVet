"use client";

import { useCallback, useEffect, useState } from "react";
import { Ban, Calculator, CheckCircle2, Image as ImageIcon, Printer, X } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  extractInvoiceChannelAmounts,
  voidInvoiceTx,
} from "@/lib/enterprise-tx";
import { useClinic } from "@/contexts/clinic-context";
import { PAYMENT_METHOD_TH, PAYMENT_STATUS_TH } from "@/lib/labels";
import { formatCurrencyTHB, formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type { DailyExpense, Invoice, ShiftClosing } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface ShiftClosingPanelProps {
  todayInvoices: Invoice[];
  todayExpenses: DailyExpense[];
  onInvoiceVoided: () => Promise<void>;
}

export function ShiftClosingPanel({
  todayInvoices,
  todayExpenses,
  onInvoiceVoided,
}: ShiftClosingPanelProps) {
  const configured = isSupabaseConfigured();
  const { settings, currentStaff, canVoidInvoice, logAudit, activeBranchId, refreshQueueCounts } =
    useClinic();

  const [closings, setClosings] = useState<ShiftClosing[]>([]);
  const [shiftName, setShiftName] = useState("ปิดกะเย็น");
  const [actualCash, setActualCash] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [reprintInvoice, setReprintInvoice] = useState<Invoice | null>(null);
  const [slipPreviewUrl, setSlipPreviewUrl] = useState<string | null>(null);

  const paidInvoices = todayInvoices.filter((i) => i.payment_status === "paid");
  const channelTotals = paidInvoices.reduce(
    (acc, inv) => {
      const ch = extractInvoiceChannelAmounts(inv);
      acc.cash = Number((acc.cash + ch.cash).toFixed(2));
      acc.transfer = Number((acc.transfer + ch.transfer).toFixed(2));
      acc.card = Number((acc.card + ch.credit_card).toFixed(2));
      return acc;
    },
    { cash: 0, transfer: 0, card: 0 }
  );
  const systemCash = channelTotals.cash;
  const systemTransfer = channelTotals.transfer;
  const systemCard = channelTotals.card;
  const totalExpenses = todayExpenses.reduce((s, e) => s + Number(e.amount), 0);

  const actualCashNum = Number(actualCash || 0);
  const cashVariance = Number((actualCashNum - systemCash).toFixed(2));

  const loadClosings = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase
      .from("shift_closings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10);
    setClosings((data ?? []) as ShiftClosing[]);
  }, []);

  useEffect(() => {
    void loadClosings();
  }, [loadClosings]);

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    try {
      const { error } = await supabase.from("shift_closings").insert({
        branch_id: activeBranchId === "all" ? null : activeBranchId,
        closing_date: getBangkokTodayIso(),
        shift_name: shiftName.trim() || "กะปกติ",
        closed_by: currentStaff.full_name,
        system_cash: systemCash,
        actual_cash: actualCashNum,
        cash_variance: cashVariance,
        system_transfer: systemTransfer,
        system_card: systemCard,
        total_expenses: totalExpenses,
        note: note.trim() || null,
      });

      if (error) throw new Error(error.message);

      await logAudit({
        action: "shift_close",
        entityType: "shift_closings",
        details: `ปิดกะ ${shiftName} เงินสดระบบ ${systemCash} นับจริง ${actualCashNum} ส่วนต่าง ${cashVariance}`,
      });

      toast.success("บันทึกปิดกะและกระทบยอดเงินสดเรียบร้อย");
      setNote("");
      await loadClosings();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกปิดกะไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmVoid() {
    const supabase = getSupabaseClient();
    if (!supabase || !voidTarget || !voidReason.trim()) {
      toast.error("กรุณาระบุเหตุผลการยกเลิกบิล");
      return;
    }
    if (!canVoidInvoice) {
      toast.error("จำกัดสิทธิ์เฉพาะผู้บริหารคลินิกเท่านั้นที่ยกเลิกบิลได้");
      return;
    }

    try {
      const { restoredCount, usedAtomicRpc } = await voidInvoiceTx(
        supabase,
        voidTarget,
        voidReason.trim()
      );

      // Log app-level audit only if DB trigger RPC was not active (avoids duplicate log rows)
      if (!usedAtomicRpc) {
        await logAudit({
          action: "void_invoice",
          entityType: "invoices",
          entityId: voidTarget.invoice_no,
          details: `ยกเลิกบิล ${voidTarget.invoice_no} ยอด ${voidTarget.paid_amount}${restoredCount > 0 ? ` (คืนสต็อก ${restoredCount} รายการ)` : ""} เหตุผล: ${voidReason.trim()}`,
        });
      }

      toast.success(
        restoredCount > 0
          ? `ยกเลิกใบเสร็จ ${voidTarget.invoice_no} และคืนสต็อก ${restoredCount} รายการเข้าคลังแล้ว`
          : `ยกเลิกใบเสร็จ ${voidTarget.invoice_no} เรียบร้อย`
      );
      setVoidTarget(null);
      setVoidReason("");
      await Promise.all([onInvoiceVoided(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ยกเลิกใบเสร็จไม่สำเร็จ");
    }
  }

  return (
    <div className="space-y-5">
      {/* End-of-Day Cash Drawer Reconciliation */}
      <Card className="no-print">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#0D9488]" />
            <h3 className="text-sm font-bold text-[#042130]">
              ปิดกะ / กระทบยอดลิ้นชักเงินสดวันนี้
            </h3>
          </div>
          <Badge tone="neutral">ผู้ปิดกะ: {currentStaff.full_name}</Badge>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-[#F6F9FA] p-3">
              <p className="text-xs text-[#666666]">เงินสดในระบบ</p>
              <p className="mt-1 text-base font-bold text-[#042130]">
                {formatCurrencyTHB(systemCash)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F6F9FA] p-3">
              <p className="text-xs text-[#666666]">โอน / PromptPay</p>
              <p className="mt-1 text-base font-bold text-[#0F766E]">
                {formatCurrencyTHB(systemTransfer)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F6F9FA] p-3">
              <p className="text-xs text-[#666666]">บัตรเครดิต / ผสม</p>
              <p className="mt-1 text-base font-bold text-[#042130]">
                {formatCurrencyTHB(systemCard)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F6F9FA] p-3">
              <p className="text-xs text-[#666666]">รายจ่ายวันนี้</p>
              <p className="mt-1 text-base font-bold text-red-700">
                -{formatCurrencyTHB(totalExpenses)}
              </p>
            </div>
          </div>

          <form onSubmit={handleCloseShift} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold">ชื่อกะ</label>
              <Input value={shiftName} onChange={(e) => setShiftName(e.target.value)} />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold">
                นับเงินสดจริง (บาท)
              </label>
              <Input
                required
                type="number"
                step="0.01"
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold">
                ส่วนต่าง (ขาด/เกิน)
              </label>
              <div
                className={`flex min-h-[44px] items-center rounded-lg border px-3 text-sm font-bold ${
                  cashVariance === 0
                    ? "border-[#E5E5E5] bg-[#F6F9FA] text-[#0F766E]"
                    : "border-red-300 bg-red-50 text-red-700"
                }`}
              >
                {cashVariance > 0 ? "+" : ""}
                {formatCurrencyTHB(cashVariance)}
              </div>
            </div>
            <div className="flex items-end sm:col-span-3">
              <Button type="submit" disabled={saving || !configured} className="w-full">
                <CheckCircle2 className="h-4 w-4" />
                {saving ? "กำลังบันทึก..." : "ยืนยันปิดกะ"}
              </Button>
            </div>
            <div className="sm:col-span-12">
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="หมายเหตุปิดกะ (เช่น เหตุผลกรณีเงินสดขาด/เกิน)"
              />
            </div>
          </form>
        </CardBody>
      </Card>

      {/* Today's Invoices + Reprint + Admin Void/Refund Audit */}
      <Card className="no-print">
        <CardHeader>
          <h3 className="text-sm font-bold text-[#042130]">
            ใบเสร็จวันนี้
          </h3>
          {!canVoidInvoice && (
            <Badge tone="neutral">เฉพาะผู้บริหารเท่านั้นที่ยกเลิกบิลได้</Badge>
          )}
        </CardHeader>
        <CardBody>
          {todayInvoices.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#666666]">
              ยังไม่มีใบเสร็จวันนี้
            </p>
          ) : (
            <div className="divide-y divide-[#E5E5E5] text-sm">
              {todayInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <span className="font-bold text-[#042130]">{inv.invoice_no}</span>
                    <Badge
                      tone={inv.payment_status === "void" ? "danger" : "brand"}
                      className="ml-2"
                    >
                      {PAYMENT_STATUS_TH[inv.payment_status] ?? inv.payment_status}
                    </Badge>
                    {inv.void_reason && (
                      <span className="ml-2 text-xs text-red-700">
                        ({inv.void_reason})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {formatCurrencyTHB(Number(inv.paid_amount))}
                    </span>
                    {inv.slip_url && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSlipPreviewUrl(inv.slip_url ?? null)}
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-[#0D9488]" />
                        ดูสลิปโอน
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReprintInvoice(inv);
                        setTimeout(() => window.print(), 60);
                      }}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      พิมพ์ซ้ำ
                    </Button>
                    {canVoidInvoice && inv.payment_status === "paid" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setVoidTarget(inv)}
                      >
                        <Ban className="h-3.5 w-3.5 text-red-600" />
                        ยกเลิกบิล
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Past Shift Closings */}
      {closings.length > 0 && (
        <Card className="no-print">
          <CardHeader>
            <h3 className="text-sm font-bold text-[#042130]">
              ประวัติปิดกะล่าสุด ({closings.length})
            </h3>
          </CardHeader>
          <CardBody>
            <div className="divide-y divide-[#E5E5E5] text-xs">
              {closings.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span>
                    <strong>{formatThaiDate(c.closing_date)}</strong> · {c.shift_name} ·
                    โดย {c.closed_by}
                  </span>
                  <span>
                    สดจริง {formatCurrencyTHB(Number(c.actual_cash))} (ส่วนต่าง{" "}
                    {formatCurrencyTHB(Number(c.cash_variance))})
                  </span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Void Confirmation Modal */}
      {voidTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <h4 className="text-base font-bold text-red-700">
              ยืนยันยกเลิกใบเสร็จ {voidTarget.invoice_no}
            </h4>
            <p className="mt-1 text-xs text-[#535862]">
              บันทึกประวัติการยกเลิกโดย {currentStaff.full_name}
            </p>
            <Input
              className="mt-4"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="ระบุเหตุผลการยกเลิกบิล / คืนเงิน *"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setVoidTarget(null);
                  setVoidReason("");
                }}
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                variant="navy"
                onClick={() => void handleConfirmVoid()}
              >
                ยืนยันยกเลิกบิล
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Reprint Receipt */}
      {reprintInvoice && (
        <div className="hidden print:block">
          <div className="mx-auto w-[80mm] bg-white p-3 text-xs text-black">
            <div className="border-b border-black pb-2 text-center">
              {settings.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={settings.logo_url}
                  alt={settings.clinic_name}
                  className="mx-auto mb-1.5 max-h-12 max-w-[120px] object-contain"
                />
              )}
              <p className="text-sm font-bold">{settings.clinic_name}</p>
              <p className="font-semibold">สำเนาใบเสร็จรับเงิน</p>
              <p>
                เลขที่ {reprintInvoice.invoice_no} ·{" "}
                {formatThaiDate(reprintInvoice.issued_at)}
              </p>
            </div>
            <div className="my-2 space-y-1">
              <div className="flex justify-between">
                <span>รวมรายการ</span>
                <span>{formatCurrencyTHB(Number(reprintInvoice.subtotal))}</span>
              </div>
              {Number(reprintInvoice.vat_amount) > 0 && (
                <div className="flex justify-between">
                  <span>VAT 7%</span>
                  <span>{formatCurrencyTHB(Number(reprintInvoice.vat_amount))}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-black pt-1 font-bold">
                <span>ยอดชำระสุทธิ</span>
                <span>{formatCurrencyTHB(Number(reprintInvoice.paid_amount))}</span>
              </div>
              <p className="pt-1 text-[10px]">
                ชำระโดย: {PAYMENT_METHOD_TH[reprintInvoice.payment_method] ?? reprintInvoice.payment_method} · สถานะ:{" "}
                {PAYMENT_STATUS_TH[reprintInvoice.payment_status] ?? reprintInvoice.payment_status}
              </p>
            </div>
          </div>
        </div>
      )}
      {/* Slip Preview Lightbox Modal */}
      {slipPreviewUrl && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSlipPreviewUrl(null)}
        >
          <div
            className="relative max-w-lg overflow-hidden rounded-2xl bg-white p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#042130]">หลักฐานสลิปโอนเงิน</p>
              <button
                type="button"
                onClick={() => setSlipPreviewUrl(null)}
                aria-label="ปิดรูปสลิป"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F6F9FA] text-[#535862] hover:bg-[#E5E5E5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={slipPreviewUrl}
              alt="หลักฐานสลิปโอนเงิน"
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
