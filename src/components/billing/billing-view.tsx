"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Database,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Upload,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useRealtimeTable } from "@/lib/use-realtime-table";
import {
  buildPaymentBreakdown,
  checkoutVisitInvoiceTx,
} from "@/lib/enterprise-tx";
import { useClinic } from "@/contexts/clinic-context";
import { formatCurrencyTHB, formatThaiDate, getBangkokStartOfDayIso, getBangkokTodayIso } from "@/lib/utils";
import type {
  DailyExpense,
  Invoice,
  Owner,
  PaymentMethod,
  Pet,
  Visit,
  VisitItem,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PromptPayQr } from "./promptpay-qr";
import { EstimatePanel } from "./estimate-panel";
import { ShiftClosingPanel } from "./shift-closing-panel";
import { RetailPosPanel } from "./retail-pos-panel";
import { PackagesPanel } from "./packages-panel";

interface PendingVisit extends Visit {
  pets?: Pick<Pet, "id" | "hn_code" | "name"> | null;
  owners?: Pick<
    Owner,
    "id" | "member_code" | "full_name" | "phone" | "discount_percent" | "deposit_balance"
  > | null;
}

type VatMode = "none" | "included" | "excluded";
type PrintSize = "80mm" | "a5";

export function BillingView() {
  const configured = isSupabaseConfigured();
  const { settings, currentStaff, activeBranchId, refreshQueueCounts } = useClinic();
  const [activeTab, setActiveTab] = useState<
    "checkout" | "retail" | "packages" | "estimates" | "shift" | "cashbook"
  >("checkout");

  const [pendingVisits, setPendingVisits] = useState<PendingVisit[]>([]);
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [visitItems, setVisitItems] = useState<VisitItem[]>([]);
  const [todayInvoices, setTodayInvoices] = useState<Invoice[]>([]);
  const [todayExpenses, setTodayExpenses] = useState<DailyExpense[]>([]);

  const [loading, setLoading] = useState<boolean>(configured);
  const [submitting, setSubmitting] = useState(false);

  // Checkout controls (VAT 7% included by default for VAT-registered clinic)
  const [extraDiscount, setExtraDiscount] = useState("0");
  const [vatMode, setVatMode] = useState<VatMode>("included");
  const [useDeposit, setUseDeposit] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [splitCash, setSplitCash] = useState("0");
  const [splitSecondMethod, setSplitSecondMethod] = useState<"transfer" | "credit_card">("transfer");
  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [printSize, setPrintSize] = useState<PrintSize>("80mm");
  const [lastInvoice, setLastInvoice] = useState<{
    invoice: Invoice;
    items: VisitItem[];
    ownerName: string;
    petName: string;
  } | null>(null);

  // Expense form
  const [expCategory, setExpCategory] = useState("ค่าเวชภัณฑ์");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expMethod, setExpMethod] = useState("cash");
  const [savingExp, setSavingExp] = useState(false);

  const loadBillingData = useCallback(async (silent = false) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);
    const todayIso = getBangkokTodayIso();
    const startOfDay = getBangkokStartOfDayIso();

    let visitsQ = supabase
      .from("visits")
      .select(
        `
        *,
        pets:pet_id (id, hn_code, name),
        owners:owner_id (id, member_code, full_name, phone, discount_percent, deposit_balance)
      `
      )
      .eq("status", "ready_for_payment")
      .order("updated_at", { ascending: false });
    let invQ = supabase
      .from("invoices")
      .select("*")
      .gte("issued_at", startOfDay)
      .order("issued_at", { ascending: false });
    let expQ = supabase
      .from("daily_expenses")
      .select("*")
      .eq("expense_date", todayIso)
      .order("created_at", { ascending: false });

    if (activeBranchId !== "all") {
      visitsQ = visitsQ.eq("branch_id", activeBranchId);
      invQ = invQ.eq("branch_id", activeBranchId);
      expQ = expQ.eq("branch_id", activeBranchId);
    }

    const [visitsRes, invRes, expRes] = await Promise.all([visitsQ, invQ, expQ]);

    if (!visitsRes.error) {
      const list = (visitsRes.data ?? []) as PendingVisit[];
      setPendingVisits(list);
      setSelectedVisitId((prev) =>
        prev && list.some((v) => v.id === prev) ? prev : (list[0]?.id ?? null)
      );
    }
    if (!invRes.error) setTodayInvoices((invRes.data ?? []) as Invoice[]);
    if (!expRes.error) setTodayExpenses((expRes.data ?? []) as DailyExpense[]);
    if (!silent) setLoading(false);
  }, [activeBranchId]);

  useEffect(() => {
    void loadBillingData(false);
  }, [loadBillingData]);

  useRealtimeTable({
    channelName: "zervy-billing-live",
    tables: ["visits", "invoices", "daily_expenses"],
    onChange: () => loadBillingData(true),
    pollIntervalMs: 12000,
    enabled: configured,
  });

  const selectedVisit =
    pendingVisits.find((v) => v.id === selectedVisitId) ?? pendingVisits[0] ?? null;

  const activeVisitId = selectedVisit?.id ?? null;

  useEffect(() => {
    if (!activeVisitId) {
      setVisitItems([]);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setExtraDiscount("0");
    setUseDeposit("0");

    void (async () => {
      const { data } = await supabase
        .from("visit_items")
        .select("*")
        .eq("visit_id", activeVisitId)
        .order("created_at", { ascending: true });
      setVisitItems((data ?? []) as VisitItem[]);
    })();
  }, [activeVisitId]);

  // Calculations
  const subtotal = visitItems.reduce((s, i) => s + Number(i.total_price ?? 0), 0);
  const memberPercent = Number(selectedVisit?.owners?.discount_percent ?? 0);
  const memberDiscount = Number(((subtotal * memberPercent) / 100).toFixed(2));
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

  const maxDeposit = Math.min(
    Number(selectedVisit?.owners?.deposit_balance ?? 0),
    grandTotal
  );
  const depositUsed = Math.min(Math.max(0, Number(useDeposit) || 0), maxDeposit);
  const netPayable = Number(Math.max(0, grandTotal - depositUsed).toFixed(2));
  const splitCashNum = Math.min(Math.max(0, Number(splitCash) || 0), netPayable);
  const splitRemainder = Number(Math.max(0, netPayable - splitCashNum).toFixed(2));

  async function handleConfirmPayment() {
    const supabase = getSupabaseClient();
    if (!supabase || !selectedVisit) return;

    setSubmitting(true);
    try {
      const breakdown = buildPaymentBreakdown({
        paymentMethod,
        paidAmount: netPayable,
        splitCash: splitCashNum,
        splitSecondMethod,
      });

      let slipUrl: string | null = null;
      if (
        slipFile &&
        (paymentMethod === "transfer" ||
          (paymentMethod === "mixed" && splitSecondMethod === "transfer"))
      ) {
        if (!slipFile.type.startsWith("image/")) {
          throw new Error("กรุณาแนบไฟล์รูปภาพสลิปโอนเงินเท่านั้น (JPG/PNG/WebP)");
        }
        if (slipFile.size > 5 * 1024 * 1024) {
          throw new Error("ขนาดไฟล์สลิปต้องไม่เกิน 5 MB");
        }
        const ext = slipFile.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "jpg";
        const slipPath = `slips/${selectedVisit.id}-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("clinic-media")
          .upload(slipPath, slipFile, { upsert: true });
        if (upErr) {
          throw new Error(`อัปโหลดสลิปไม่สำเร็จ: ${upErr.message}`);
        }
        const { data: pub } = supabase.storage
          .from("clinic-media")
          .getPublicUrl(slipPath);
        slipUrl = pub.publicUrl;
      }

      const txRes = await checkoutVisitInvoiceTx(supabase, {
        visitId: selectedVisit.id,
        ownerId: selectedVisit.owner_id,
        ownerDepositBalance: Number(selectedVisit.owners?.deposit_balance ?? 0),
        branchId:
          activeBranchId === "all"
            ? (selectedVisit.branch_id ?? currentStaff.branch_id ?? null)
            : activeBranchId,
        subtotal,
        memberDiscount,
        extraDiscount: extraDiscNum,
        vatAmount,
        grandTotal,
        depositUsed,
        paidAmount: netPayable,
        paymentMethod,
        paymentBreakdown: breakdown,
        receiptType: vatMode === "none" ? "receipt" : "tax_invoice",
        issuedBy: currentStaff.full_name,
        slipUrl,
        items: visitItems,
        fallbackSeqHint: todayInvoices.length,
      });
      setSlipFile(null);

      if (txRes.warnings.length > 0) {
        toast.warning(
          `ปิดบิลสำเร็จ (${txRes.invoice.invoice_no}) แต่สต็อกบางรายการไม่พอ: ${txRes.warnings[0]}`
        );
      } else {
        toast.success(`รับชำระเงิน ${txRes.invoice.invoice_no} เรียบร้อย`);
      }

      setLastInvoice({
        invoice: txRes.invoice,
        items: visitItems,
        ownerName: selectedVisit.owners?.full_name ?? "-",
        petName: selectedVisit.pets?.name ?? "-",
      });

      await Promise.all([loadBillingData(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกการชำระเงินไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !expDesc.trim() || !Number(expAmount)) return;

    setSavingExp(true);
    try {
      const todayIso = getBangkokTodayIso();
      const { error } = await supabase.from("daily_expenses").insert({
        branch_id:
          activeBranchId === "all"
            ? (currentStaff.branch_id ?? null)
            : activeBranchId,
        expense_date: todayIso,
        category: expCategory,
        description: expDesc.trim(),
        amount: Number(expAmount),
        payment_method: expMethod,
      });
      if (error) throw new Error(error.message);
      setExpDesc("");
      setExpAmount("");
      toast.success("บันทึกรายจ่ายแล้ว");
      await Promise.all([loadBillingData(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกรายจ่ายไม่สำเร็จ");
    } finally {
      setSavingExp(false);
    }
  }

  const totalIncomeToday = todayInvoices.reduce(
    (s, inv) => s + Number(inv.paid_amount ?? 0),
    0
  );
  const totalExpenseToday = todayExpenses.reduce(
    (s, exp) => s + Number(exp.amount ?? 0),
    0
  );

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      {/* Top Tabs */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-[45px] border border-[#E5E5E5] bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveTab("checkout")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              activeTab === "checkout"
                ? "bg-[#0F766E] text-white"
                : "text-[#535862] hover:text-[#042130]"
            }`}
          >
            รอชำระ ({pendingVisits.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("retail")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              activeTab === "retail"
                ? "bg-[#0F766E] text-white"
                : "text-[#535862] hover:text-[#042130]"
            }`}
          >
            ขายหน้าร้าน ปลีก/ส่ง
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("packages")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              activeTab === "packages"
                ? "bg-[#0F766E] text-white"
                : "text-[#535862] hover:text-[#042130]"
            }`}
          >
            คอร์ส / แพ็กเกจ
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("estimates")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              activeTab === "estimates"
                ? "bg-[#0F766E] text-white"
                : "text-[#535862] hover:text-[#042130]"
            }`}
          >
            ใบประเมินราคา
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("shift")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              activeTab === "shift"
                ? "bg-[#0F766E] text-white"
                : "text-[#535862] hover:text-[#042130]"
            }`}
          >
            ปิดกะ / ใบเสร็จวันนี้
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("cashbook")}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              activeTab === "cashbook"
                ? "bg-[#0F766E] text-white"
                : "text-[#535862] hover:text-[#042130]"
            }`}
          >
            รายรับ-รายจ่าย
          </button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void loadBillingData()}
          disabled={loading || !configured}
          aria-label="รีเฟรช"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {!configured && (
        <div
          role="status"
          className="no-print flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>ยังไม่ได้เชื่อมต่อฐานข้อมูล</span>
        </div>
      )}

      {/* TAB: Retail / Wholesale POS + Hold Bill F11 + Barcode Scanner */}
      {activeTab === "retail" && (
        <RetailPosPanel onCompleted={loadBillingData} />
      )}

      {/* TAB: Prepaid Packages / Course Quota Wallet */}
      {activeTab === "packages" && <PackagesPanel />}

      {/* TAB 1: Checkout */}
      {activeTab === "checkout" && (
        <div className="no-print grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader>
              <h2 className="text-sm font-bold text-[#042130]">
                คิวรอชำระ ({pendingVisits.length})
              </h2>
            </CardHeader>
            <div className="divide-y divide-[#E5E5E5]">
              {loading ? (
                <p className="p-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
              ) : pendingVisits.length === 0 ? (
                <p className="p-6 text-center text-sm text-[#666666]">
                  ไม่มีเคสรอชำระเงิน
                </p>
              ) : (
                pendingVisits.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVisitId(v.id)}
                    className={`flex min-h-[64px] w-full items-center justify-between gap-2 px-4 py-3 text-left ${
                      selectedVisit?.id === v.id
                        ? "border-l-4 border-[#0D9488] bg-[#ECF1F5]"
                        : "hover:bg-[#F6F9FA]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#042130]">
                        {v.pets?.name ?? "-"} ({v.owners?.full_name ?? "-"})
                      </p>
                      <p className="text-xs text-[#535862]">{v.visit_no}</p>
                    </div>
                    <Badge tone="brand">รอชำระ</Badge>
                  </button>
                ))
              )}
            </div>
          </Card>

          <div className="space-y-5 lg:col-span-8">
            {lastInvoice && (
              <Card className="border-[#0D9488]">
                <CardBody className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0F766E]">
                    <CheckCircle2 className="h-5 w-5 text-[#0D9488]" />
                    <span>
                      ออกใบเสร็จ {lastInvoice.invoice.invoice_no} (
                      {formatCurrencyTHB(Number(lastInvoice.invoice.paid_amount))})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPrintSize("80mm");
                        setTimeout(() => window.print(), 60);
                      }}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      พิมพ์ 80mm
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setPrintSize("a5");
                        setTimeout(() => window.print(), 60);
                      }}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      พิมพ์ A5
                    </Button>
                  </div>
                </CardBody>
              </Card>
            )}

            {!selectedVisit ? (
              <Card>
                <CardBody className="py-12 text-center text-sm text-[#666666]">
                  เลือกเคสรอชำระเงินจากด้านซ้าย
                </CardBody>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-[#0D9488]" />
                    <h3 className="text-sm font-bold text-[#042130]">
                      สรุปค่าใช้จ่าย · {selectedVisit.visit_no}
                    </h3>
                  </div>
                  <Badge tone="neutral">
                    {selectedVisit.owners?.full_name ?? "-"}
                  </Badge>
                </CardHeader>

                <CardBody className="space-y-5">
                  {/* Items */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                          <th className="pb-2 pr-3 font-semibold">รายการ</th>
                          <th className="pb-2 pr-3 font-semibold">จำนวน</th>
                          <th className="pb-2 font-semibold text-right">รวม</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E5]">
                        {visitItems.map((it) => (
                          <tr key={it.id}>
                            <td className="py-2.5 pr-3 font-medium text-[#042130]">
                              {it.item_name}
                            </td>
                            <td className="py-2.5 pr-3 text-[#535862]">
                              {it.quantity} {it.unit}
                            </td>
                            <td className="py-2.5 text-right font-semibold text-[#042130]">
                              {formatCurrencyTHB(Number(it.total_price))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Discount / VAT / Deposit Controls */}
                  <div className="grid grid-cols-1 gap-3 border-t border-[#E5E5E5] pt-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#042130]">
                        ส่วนลดเพิ่มเติม (บาท)
                      </label>
                      <Input
                        type="number"
                        min="0"
                        value={extraDiscount}
                        onChange={(e) => setExtraDiscount(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#042130]">
                        ภาษีมูลค่าเพิ่ม (VAT)
                      </label>
                      <select
                        value={vatMode}
                        onChange={(e) => setVatMode(e.target.value as VatMode)}
                        className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
                      >
                        <option value="none">ไม่มี VAT (0%)</option>
                        <option value="included">VAT 7% (รวมในราคา)</option>
                        <option value="excluded">VAT 7% (บวกเพิ่ม)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#042130]">
                        หักมัดจำ (คงเหลือ {formatCurrencyTHB(maxDeposit)})
                      </label>
                      <Input
                        type="number"
                        min="0"
                        max={maxDeposit}
                        value={useDeposit}
                        onChange={(e) => setUseDeposit(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Totals & Payment Method */}
                  <div className="space-y-1.5 rounded-xl bg-[#F6F9FA] p-4 text-sm">
                    <div className="flex justify-between text-[#535862]">
                      <span>รวมรายการ</span>
                      <span>{formatCurrencyTHB(subtotal)}</span>
                    </div>
                    {memberDiscount > 0 && (
                      <div className="flex justify-between text-[#0F766E]">
                        <span>ส่วนลดสมาชิก ({memberPercent}%)</span>
                        <span>-{formatCurrencyTHB(memberDiscount)}</span>
                      </div>
                    )}
                    {extraDiscNum > 0 && (
                      <div className="flex justify-between text-[#0F766E]">
                        <span>ส่วนลดเพิ่มเติม</span>
                        <span>-{formatCurrencyTHB(extraDiscNum)}</span>
                      </div>
                    )}
                    {vatAmount > 0 && (
                      <div className="flex justify-between text-[#535862]">
                        <span>VAT 7%</span>
                        <span>{formatCurrencyTHB(vatAmount)}</span>
                      </div>
                    )}
                    {depositUsed > 0 && (
                      <div className="flex justify-between text-[#0F766E]">
                        <span>หักมัดจำ</span>
                        <span>-{formatCurrencyTHB(depositUsed)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-[#E5E5E5] pt-2 text-base font-bold text-[#042130]">
                      <span>ยอดชำระสุทธิ</span>
                      <span className="text-[#0F766E]">
                        {formatCurrencyTHB(netPayable)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["cash", "เงินสด"],
                          ["transfer", "โอน/PromptPay QR"],
                          ["credit_card", "บัตรเครดิต"],
                          ["mixed", "ผสม"],
                        ] as Array<[PaymentMethod, string]>
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setPaymentMethod(val)}
                          className={`min-h-[40px] rounded-[45px] border px-4 text-xs font-semibold ${
                            paymentMethod === val
                              ? "border-[#0F766E] bg-[#0F766E] text-white"
                              : "border-[#CCCCCC] bg-white text-[#535862]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <Button
                      type="button"
                      disabled={submitting || visitItems.length === 0}
                      onClick={() => void handleConfirmPayment()}
                    >
                      <CreditCard className="h-4 w-4" />
                      {submitting ? "กำลังบันทึก..." : "รับชำระเงิน & ออกใบเสร็จ"}
                    </Button>
                  </div>

                  {paymentMethod === "mixed" && (
                    <div className="space-y-3 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
                      <p className="text-xs font-bold text-[#042130]">
                        แยกชำระแบบผสม (เงินสด + โอนเงิน/บัตรเครดิต)
                      </p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#042130]">
                            ยอดรับเงินสด (บาท)
                          </label>
                          <Input
                            type="number"
                            min="0"
                            max={netPayable}
                            step="0.01"
                            value={splitCash}
                            onChange={(e) => setSplitCash(e.target.value)}
                            placeholder="0"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#042130]">
                            ช่องทางส่วนที่เหลือ
                          </label>
                          <select
                            value={splitSecondMethod}
                            onChange={(e) =>
                              setSplitSecondMethod(
                                e.target.value as "transfer" | "credit_card"
                              )
                            }
                            className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold"
                          >
                            <option value="transfer">โอนเงิน / PromptPay QR</option>
                            <option value="credit_card">บัตรเครดิต</option>
                          </select>
                        </div>
                        <div className="rounded-lg bg-white px-3 py-2 border border-[#E5E5E5]">
                          <p className="text-[11px] text-[#535862]">
                            ยอด{splitSecondMethod === "transfer" ? "โอน" : "รูดบัตร"}ส่วนที่เหลือ
                          </p>
                          <p className="mt-0.5 text-base font-bold text-[#0F766E]">
                            {formatCurrencyTHB(splitRemainder)}
                          </p>
                        </div>
                      </div>
                      {splitSecondMethod === "transfer" && splitRemainder > 0 && (
                        <div className="space-y-3">
                          <PromptPayQr
                            promptpayId={settings.promptpay_id ?? ""}
                            amount={splitRemainder}
                            clinicName={settings.clinic_name}
                            bankName={settings.bank_name}
                            bankAccountName={settings.bank_account_name}
                            bankAccountNo={settings.bank_account_no}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#0D9488] bg-white px-4 py-3 text-xs">
                            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#0F766E]">
                              <Upload className="h-4 w-4" />
                              <span>
                                {slipFile
                                  ? `แนบสลิปแล้ว: ${slipFile.name}`
                                  : "แนบรูปสลิปโอนเงิน (หลักฐานกันสลิปปลอม)"}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={(e) => setSlipFile(e.target.files?.[0] ?? null)}
                              />
                            </label>
                            {slipFile && (
                              <button
                                type="button"
                                onClick={() => setSlipFile(null)}
                                className="font-semibold text-red-600 hover:underline"
                              >
                                ลบรูป
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {paymentMethod === "transfer" && (
                    <div className="space-y-3">
                      <PromptPayQr
                        promptpayId={settings.promptpay_id ?? ""}
                        amount={netPayable}
                        clinicName={settings.clinic_name}
                        bankName={settings.bank_name}
                        bankAccountName={settings.bank_account_name}
                        bankAccountNo={settings.bank_account_no}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#0D9488] bg-[#F0FDFA] px-4 py-3 text-xs">
                        <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#0F766E]">
                          <Upload className="h-4 w-4" />
                          <span>
                            {slipFile
                              ? `แนบสลิปแล้ว: ${slipFile.name}`
                              : "แนบรูปสลิปโอนเงิน (หลักฐานกันสลิปปลอม)"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => setSlipFile(e.target.files?.[0] ?? null)}
                          />
                        </label>
                        {slipFile && (
                          <button
                            type="button"
                            onClick={() => setSlipFile(null)}
                            className="font-semibold text-red-600 hover:underline"
                          >
                            ลบรูป
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Treatment Estimates */}
      {activeTab === "estimates" && (
        <div className="no-print">
          <EstimatePanel onConvertedToBilling={loadBillingData} />
        </div>
      )}

      {/* TAB 3: Shift Closing & Void Audit */}
      {activeTab === "shift" && (
        <div className="no-print">
          <ShiftClosingPanel
            todayInvoices={todayInvoices}
            todayExpenses={todayExpenses}
            onInvoiceVoided={loadBillingData}
          />
        </div>
      )}

      {/* TAB 4: Daily Income & Expenses */}
      {activeTab === "cashbook" && (
        <div className="no-print space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="p-5">
              <p className="text-xs font-semibold text-[#535862]">รายรับวันนี้</p>
              <p className="mt-2 text-2xl font-bold text-[#0F766E]">
                {formatCurrencyTHB(totalIncomeToday)}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-semibold text-[#535862]">รายจ่ายวันนี้</p>
              <p className="mt-2 text-2xl font-bold text-red-700">
                {formatCurrencyTHB(totalExpenseToday)}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-semibold text-[#535862]">คงเหลือสุทธิ</p>
              <p className="mt-2 text-2xl font-bold text-[#042130]">
                {formatCurrencyTHB(totalIncomeToday - totalExpenseToday)}
              </p>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#0D9488]" />
                <h3 className="text-sm font-bold text-[#042130]">
                  บันทึกรายจ่ายประจำวัน
                </h3>
              </div>
            </CardHeader>
            <CardBody className="space-y-4">
              <form
                onSubmit={handleAddExpense}
                className="grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <Input
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    placeholder="หมวดหมู่"
                  />
                </div>
                <div className="sm:col-span-4">
                  <Input
                    required
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="รายละเอียดรายจ่าย"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    required
                    type="number"
                    min="1"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="จำนวนเงิน"
                  />
                </div>
                <div className="sm:col-span-1">
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2 text-xs"
                  >
                    <option value="cash">สด</option>
                    <option value="transfer">โอน</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Button
                    type="submit"
                    disabled={savingExp || !configured}
                    className="w-full"
                  >
                    <Plus className="h-4 w-4" />
                    บันทึก
                  </Button>
                </div>
              </form>

              {todayExpenses.length === 0 ? (
                <p className="py-4 text-center text-sm text-[#666666]">
                  ยังไม่มีรายจ่ายวันนี้
                </p>
              ) : (
                <ul className="divide-y divide-[#E5E5E5] text-sm">
                  {todayExpenses.map((ex) => (
                    <li
                      key={ex.id}
                      className="flex items-center justify-between py-2.5"
                    >
                      <div>
                        <span className="font-semibold text-[#042130]">
                          {ex.description}
                        </span>
                        <span className="ml-2 text-xs text-[#666666]">
                          ({ex.category})
                        </span>
                      </div>
                      <span className="font-bold text-red-700">
                        -{formatCurrencyTHB(Number(ex.amount))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* Printable Receipt (80mm Thermal / A5) */}
      {lastInvoice && (
        <div className="hidden print:block">
          <div
            className={`mx-auto bg-white p-3 text-black ${
              printSize === "80mm" ? "w-[80mm] text-[11px]" : "w-[148mm] text-xs"
            }`}
          >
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
              {settings.tax_id && (
                <p className="text-[10px]">เลขผู้เสียภาษี {settings.tax_id}</p>
              )}
              {settings.phone && (
                <p className="text-[10px]">โทร. {settings.phone}</p>
              )}
              <p className="mt-0.5 font-semibold">
                {lastInvoice.invoice.receipt_type === "tax_invoice"
                  ? "ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ"
                  : "ใบเสร็จรับเงิน"}
              </p>
              <p>
                เลขที่ {lastInvoice.invoice.invoice_no} ·{" "}
                {formatThaiDate(lastInvoice.invoice.issued_at)}
              </p>
            </div>

            <div className="my-2">
              <p>ลูกค้า: {lastInvoice.ownerName}</p>
              <p>สัตว์เลี้ยง: {lastInvoice.petName}</p>
            </div>

            <table className="w-full border-y border-black py-1">
              <tbody>
                {lastInvoice.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-0.5">
                      {it.item_name} x{it.quantity}
                    </td>
                    <td className="py-0.5 text-right">
                      {formatCurrencyTHB(Number(it.total_price))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-2 space-y-0.5 text-right">
              <p>รวม: {formatCurrencyTHB(Number(lastInvoice.invoice.subtotal))}</p>
              {Number(lastInvoice.invoice.vat_amount) > 0 && (
                <p>
                  VAT 7%: {formatCurrencyTHB(Number(lastInvoice.invoice.vat_amount))}
                </p>
              )}
              <p className="text-sm font-bold">
                ชำระสุทธิ: {formatCurrencyTHB(Number(lastInvoice.invoice.paid_amount))}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
