"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Database,
  Download,
  FileCheck2,
  FileMinus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { nextDocNo } from "@/lib/enterprise-tx";
import { useClinic } from "@/contexts/clinic-context";
import { exportMonthlyAccountingExcel } from "@/lib/accounting-excel";
import { PAYMENT_STATUS_TH } from "@/lib/labels";
import { formatCurrencyTHB, formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type {
  Invoice,
  Owner,
  PurchaseTaxRecord,
  TaxCreditNote,
  VisitItem,
  WhtCertificate,
  WhtFormType,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  CreditNoteSheet,
  FullTaxInvoiceSheet,
  InputVatReportSheet,
  OutputVatReportSheet,
  Wht50TawiSheet,
} from "./tax-print-sheets";

interface InvoiceWithOwner extends Invoice {
  owners?: Pick<Owner, "full_name" | "phone" | "address"> | null;
}

type PrintDoc =
  | {
      kind: "tax_invoice";
      invoice: InvoiceWithOwner;
      copyLabel: "ต้นฉบับ" | "สำเนา";
      customerTaxId: string;
      customerBranch: string;
    }
  | { kind: "batch_monthly_invoices" }
  | { kind: "output_vat_report" }
  | { kind: "input_vat_report" }
  | { kind: "credit_note"; cn: TaxCreditNote }
  | { kind: "wht"; wht: WhtCertificate };

export function AccountingView() {
  const configured = isSupabaseConfigured();
  const { settings, activeBranchId, logAudit } = useClinic();

  const [tab, setTab] = useState<
    "invoices" | "output_vat" | "input_vat" | "wht" | "expenses"
  >("invoices");
  const [monthStr, setMonthStr] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState<boolean>(configured);

  const [invoices, setInvoices] = useState<InvoiceWithOwner[]>([]);
  const [visitItems, setVisitItems] = useState<VisitItem[]>([]);
  const [creditNotes, setCreditNotes] = useState<TaxCreditNote[]>([]);
  const [purchaseTaxes, setPurchaseTaxes] = useState<PurchaseTaxRecord[]>([]);
  const [whtList, setWhtList] = useState<WhtCertificate[]>([]);

  // Print target
  const [printDoc, setPrintDoc] = useState<PrintDoc | null>(null);
  const [taxIdOverrides, setTaxIdOverrides] = useState<Record<string, string>>({});
  const [savedOwnerTaxIds, setSavedOwnerTaxIds] = useState<Record<string, string>>({});

  // Non-VAT General Expense Form
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expCategory, setExpCategory] = useState("เงินเดือน / ค่าแรงพนักงาน");
  const [expVendor, setExpVendor] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [savingExp, setSavingExp] = useState(false);

  // Credit Note Modal
  const [cnModalInv, setCnModalInv] = useState<InvoiceWithOwner | null>(null);
  const [cnReason, setCnReason] = useState("ยกเลิก/แก้ไขรายการบริการ");
  const [savingCn, setSavingCn] = useState(false);

  // Purchase Tax Form
  const [ptDate, setPtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ptInvNo, setPtInvNo] = useState("");
  const [ptVendor, setPtVendor] = useState("");
  const [ptVendorTaxId, setPtVendorTaxId] = useState("");
  const [ptDesc, setPtDesc] = useState("");
  const [ptBeforeVat, setPtBeforeVat] = useState("");
  const [savingPt, setSavingPt] = useState(false);

  // WHT 50 ทวิ Form
  const [whtDate, setWhtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [whtFormType, setWhtFormType] = useState<WhtFormType>("pnd3");
  const [whtPayee, setWhtPayee] = useState("");
  const [whtTaxId, setWhtTaxId] = useState("");
  const [whtAddr, setWhtAddr] = useState("");
  const [whtIncome, setWhtIncome] = useState("ค่าวิชาชีพอิสระ (สัตวแพทย์)");
  const [whtGross, setWhtGross] = useState("");
  const [whtRate, setWhtRate] = useState("3");
  const [savingWht, setSavingWht] = useState(false);

  // Edit Purchase Tax Modal
  const [editingPt, setEditingPt] = useState<PurchaseTaxRecord | null>(null);
  const [editPtDate, setEditPtDate] = useState("");
  const [editPtInvNo, setEditPtInvNo] = useState("");
  const [editPtVendor, setEditPtVendor] = useState("");
  const [editPtVendorTaxId, setEditPtVendorTaxId] = useState("");
  const [editPtDesc, setEditPtDesc] = useState("");
  const [editPtBeforeVat, setEditPtBeforeVat] = useState("");
  const [savingEditPt, setSavingEditPt] = useState(false);

  // Edit WHT 50 ทวิ Modal
  const [editingWht, setEditingWht] = useState<WhtCertificate | null>(null);
  const [editWhtDate, setEditWhtDate] = useState("");
  const [editWhtFormType, setEditWhtFormType] = useState<WhtFormType>("pnd3");
  const [editWhtPayee, setEditWhtPayee] = useState("");
  const [editWhtTaxId, setEditWhtTaxId] = useState("");
  const [editWhtAddr, setEditWhtAddr] = useState("");
  const [editWhtIncome, setEditWhtIncome] = useState("");
  const [editWhtGross, setEditWhtGross] = useState("");
  const [editWhtRate, setEditWhtRate] = useState("3");
  const [savingEditWht, setSavingEditWht] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "purchase_tax" | "wht";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTaxData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const [y, m] = monthStr.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const startDate = `${monthStr}-01`;
    const endDate = `${monthStr}-${String(lastDay).padStart(2, "0")}`;
    const startIso = `${startDate}T00:00:00+07:00`;
    const endIso = `${endDate}T23:59:59+07:00`;

    let invQ = supabase
      .from("invoices")
      .select("*, owners:owner_id (full_name, phone, address)")
      .gte("issued_at", startIso)
      .lte("issued_at", endIso)
      .order("issued_at", { ascending: true });
    let ptQ = supabase
      .from("purchase_tax_records")
      .select("*")
      .gte("tax_date", startDate)
      .lte("tax_date", endDate)
      .order("tax_date", { ascending: false });
    let whtQ = supabase
      .from("wht_certificates")
      .select("*")
      .gte("payment_date", startDate)
      .lte("payment_date", endDate)
      .order("payment_date", { ascending: false });

    if (activeBranchId !== "all") {
      invQ = invQ.eq("branch_id", activeBranchId);
      ptQ = ptQ.eq("branch_id", activeBranchId);
      whtQ = whtQ.eq("branch_id", activeBranchId);
    }

    const [invRes, cnRes, ptRes, whtRes] = await Promise.all([
      invQ,
      supabase
        .from("tax_credit_notes")
        .select("*")
        .gte("issued_at", startIso)
        .lte("issued_at", endIso)
        .order("issued_at", { ascending: false }),
      ptQ,
      whtQ,
    ]);

    const monthInvoices = (!invRes.error ? (invRes.data ?? []) : []) as InvoiceWithOwner[];
    setInvoices(monthInvoices);

    // ดึงเฉพาะรายการสินค้าของบิลในเดือนที่เลือก ป้องกันติดเพดาน 1,000 แถวเมื่อข้อมูลสะสมหลายพันเคส
    const monthVisitIds = Array.from(
      new Set(
        monthInvoices
          .map((inv) => inv.visit_id)
          .filter((vid): vid is string => Boolean(vid))
      )
    );
    if (monthVisitIds.length > 0) {
      const { data: viData, error: viErr } = await supabase
        .from("visit_items")
        .select("*")
        .in("visit_id", monthVisitIds);
      if (!viErr) setVisitItems((viData ?? []) as VisitItem[]);
    } else {
      setVisitItems([]);
    }

    if (!cnRes.error) setCreditNotes((cnRes.data ?? []) as TaxCreditNote[]);
    if (!ptRes.error) setPurchaseTaxes((ptRes.data ?? []) as PurchaseTaxRecord[]);
    if (!whtRes.error) setWhtList((whtRes.data ?? []) as WhtCertificate[]);
    setLoading(false);
  }, [monthStr, activeBranchId]);

  useEffect(() => {
    void loadTaxData();
  }, [loadTaxData]);

  // Load saved customer Tax IDs (13-digit) from localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("zervy_vet_owner_tax_ids_v1");
      if (raw) setSavedOwnerTaxIds(JSON.parse(raw) as Record<string, string>);
    } catch {
      // ignore
    }
  }, []);

  function updateCustomerTaxId(inv: InvoiceWithOwner, value: string) {
    setTaxIdOverrides((prev) => ({ ...prev, [inv.id]: value }));
    if (inv.owner_id && typeof window !== "undefined") {
      setSavedOwnerTaxIds((prev) => {
        const next = { ...prev, [inv.owner_id]: value.trim() };
        try {
          window.localStorage.setItem(
            "zervy_vet_owner_tax_ids_v1",
            JSON.stringify(next)
          );
        } catch {
          // ignore
        }
        return next;
      });
    }
  }

  function getCustomerTaxId(inv: InvoiceWithOwner): string {
    if (taxIdOverrides[inv.id] !== undefined) return taxIdOverrides[inv.id];
    if (inv.owner_id && savedOwnerTaxIds[inv.owner_id]) {
      return savedOwnerTaxIds[inv.owner_id];
    }
    return "";
  }

  // Separate VAT Purchase Taxes (for PP30) vs Non-VAT General Expenses
  const vatPurchaseTaxes = useMemo(
    () => purchaseTaxes.filter((p) => Number(p.vat_amount ?? 0) > 0),
    [purchaseTaxes]
  );
  const nonVatExpenses = useMemo(
    () => purchaseTaxes.filter((p) => Number(p.vat_amount ?? 0) === 0),
    [purchaseTaxes]
  );

  // Monthly PP30 Calculations
  const activeInvoices = useMemo(
    () => invoices.filter((i) => i.payment_status === "paid"),
    [invoices]
  );
  const grossOutputVat = activeInvoices.reduce(
    (s, i) => s + Number(i.vat_amount ?? 0),
    0
  );
  const grossOutputTotal = activeInvoices.reduce(
    (s, i) => s + Number(i.grand_total ?? 0),
    0
  );
  const grossOutputBeforeVat = Number((grossOutputTotal - grossOutputVat).toFixed(2));

  const totalCnBeforeVat = creditNotes.reduce(
    (s, c) => s + Number(c.before_vat ?? 0),
    0
  );
  const totalCnVat = creditNotes.reduce((s, c) => s + Number(c.vat_amount ?? 0), 0);
  const netOutputBeforeVat = Number(
    Math.max(0, grossOutputBeforeVat - totalCnBeforeVat).toFixed(2)
  );
  const netOutputVat = Number(Math.max(0, grossOutputVat - totalCnVat).toFixed(2));

  const totalInputVat = vatPurchaseTaxes.reduce(
    (s, p) => s + Number(p.vat_amount ?? 0),
    0
  );
  const totalInputBeforeVat = vatPurchaseTaxes.reduce(
    (s, p) => s + Number(p.before_vat ?? 0),
    0
  );
  const totalNonVatExpenses = nonVatExpenses.reduce(
    (s, p) => s + Number(p.total_amount ?? 0),
    0
  );

  // PP30 Net = Output VAT - Input VAT
  const pp30Net = Number((netOutputVat - totalInputVat).toFixed(2));
  const totalWhtAmount = whtList.reduce((s, w) => s + Number(w.wht_amount ?? 0), 0);

  async function handleAddNonVatExpense(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const amount = Number(expAmount);
    if (!supabase || !expVendor.trim() || !Number.isFinite(amount) || amount <= 0) {
      return;
    }

    setSavingExp(true);
    try {
      const expNo = `EXP-${expDate.replace(/-/g, "")}-${String(
        nonVatExpenses.length + 1
      ).padStart(3, "0")}`;
      const descText = expDesc.trim()
        ? `[${expCategory}] ${expDesc.trim()}`
        : `[${expCategory}]`;

      const { error } = await supabase.from("purchase_tax_records").insert({
        branch_id: activeBranchId === "all" ? null : activeBranchId,
        tax_date: expDate,
        tax_invoice_no: expNo,
        vendor_name: expVendor.trim(),
        vendor_tax_id: null,
        description: descText,
        before_vat: Number(amount.toFixed(2)),
        vat_amount: 0,
        total_amount: Number(amount.toFixed(2)),
      });
      if (error) throw new Error(error.message);

      toast.success("บันทึกค่าใช้จ่ายทั่วไปเรียบร้อยแล้ว");
      setExpVendor("");
      setExpDesc("");
      setExpAmount("");
      await loadTaxData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกค่าใช้จ่ายไม่สำเร็จ");
    } finally {
      setSavingExp(false);
    }
  }

  function handleExportRdPrep(formType: WhtFormType) {
    const rows = whtList.filter((w) => w.form_type === formType);
    if (rows.length === 0) {
      toast.error(
        `ไม่มีรายการ ${formType === "pnd3" ? "ภ.ง.ด.3" : "ภ.ง.ด.53"} ในเดือน ${monthStr}`
      );
      return;
    }

    // Pipe-delimited format compatible with Thai Revenue Department RD Prep import
    const lines = rows.map((w, idx) => {
      const [y, m, d] = (w.payment_date || "").slice(0, 10).split("-");
      const thaiDate = y && m && d ? `${d}/${m}/${Number(y) + 543}` : "";
      const cleanTaxId = (w.payee_tax_id || "").replace(/\D/g, "");
      const cleanName = (w.payee_name || "").replace(/\|/g, " ").trim();
      const cleanAddr = (w.payee_address || "-").replace(/\|/g, " ").trim();
      const cleanIncome = (w.income_type || "ค่าบริการ").replace(/\|/g, " ").trim();
      return [
        idx + 1,
        cleanTaxId,
        cleanName,
        cleanAddr,
        thaiDate,
        cleanIncome,
        Number(w.wht_rate ?? 3).toFixed(2),
        Number(w.gross_amount ?? 0).toFixed(2),
        Number(w.wht_amount ?? 0).toFixed(2),
        "1", // 1 = หัก ณ ที่จ่าย
      ].join("|");
    });

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `RDPrep_${formType.toUpperCase()}_${monthStr}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(
      `ดาวน์โหลดไฟล์ RD Prep (${formType === "pnd3" ? "ภ.ง.ด.3" : "ภ.ง.ด.53"}) แล้ว`
    );
  }

  function triggerPrint(doc: PrintDoc) {
    setPrintDoc(doc);
    setTimeout(() => window.print(), 80);
  }

  async function handleIssueCreditNote(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !cnModalInv || !cnReason.trim()) return;

    setSavingCn(true);
    try {
      const yyyymmdd = getBangkokTodayIso().replace(/-/g, "");
      const cnNo = await nextDocNo(supabase, {
        prefix: "CN",
        dateKey: yyyymmdd,
        pad: 3,
        fallback: () =>
          `CN-${yyyymmdd}-${String(creditNotes.length + 1).padStart(3, "0")}`,
      });
      const total = Number(cnModalInv.grand_total ?? 0);
      const vat = Number(cnModalInv.vat_amount ?? 0);
      const beforeVat = Number((total - vat).toFixed(2));

      const { error } = await supabase.from("tax_credit_notes").insert({
        branch_id: activeBranchId === "all" ? null : activeBranchId,
        cn_no: cnNo,
        invoice_id: cnModalInv.id,
        ref_invoice_no: cnModalInv.invoice_no,
        customer_name: cnModalInv.owners?.full_name ?? "ลูกค้าทั่วไป",
        customer_tax_id: taxIdOverrides[cnModalInv.id] || null,
        reason: cnReason.trim(),
        before_vat: beforeVat,
        vat_amount: vat,
        total_amount: total,
      });

      if (error) throw new Error(error.message);

      await logAudit({
        action: "issue_credit_note",
        entityType: "tax_credit_notes",
        entityId: cnNo,
        details: `ออกใบลดหนี้ ${cnNo} อ้างอิง ${cnModalInv.invoice_no} เหตุผล: ${cnReason.trim()}`,
      });

      toast.success(`ออกใบลดหนี้ ${cnNo} เรียบร้อย`);
      setCnModalInv(null);
      await loadTaxData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ออกใบลดหนี้ไม่สำเร็จ");
    } finally {
      setSavingCn(false);
    }
  }

  async function handleAddPurchaseTax(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const before = Number(ptBeforeVat);
    if (!supabase || !ptInvNo.trim() || !ptVendor.trim() || !before) return;

    setSavingPt(true);
    try {
      const vat = Number((before * 0.07).toFixed(2));
      const total = Number((before + vat).toFixed(2));

      const { error } = await supabase.from("purchase_tax_records").insert({
        branch_id: activeBranchId === "all" ? null : activeBranchId,
        tax_date: ptDate,
        tax_invoice_no: ptInvNo.trim(),
        vendor_name: ptVendor.trim(),
        vendor_tax_id: ptVendorTaxId.trim() || null,
        description: ptDesc.trim() || null,
        before_vat: before,
        vat_amount: vat,
        total_amount: total,
      });

      if (error) throw new Error(error.message);
      toast.success("บันทึกใบกำกับภาษีซื้อแล้ว");
      setPtInvNo("");
      setPtVendor("");
      setPtVendorTaxId("");
      setPtDesc("");
      setPtBeforeVat("");
      await loadTaxData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกภาษีซื้อไม่สำเร็จ");
    } finally {
      setSavingPt(false);
    }
  }

  async function handleAddWht(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const gross = Number(whtGross);
    const rate = Number(whtRate);
    if (!supabase || !whtPayee.trim() || !whtTaxId.trim() || !gross) return;

    setSavingWht(true);
    try {
      const yyyymmdd = whtDate.replace(/-/g, "");
      const certNo = await nextDocNo(supabase, {
        prefix: "WHT",
        dateKey: yyyymmdd,
        pad: 3,
        fallback: () =>
          `WHT-${yyyymmdd}-${String(whtList.length + 1).padStart(3, "0")}`,
      });
      const whtAmt = Number(((gross * rate) / 100).toFixed(2));

      const { error } = await supabase.from("wht_certificates").insert({
        branch_id: activeBranchId === "all" ? null : activeBranchId,
        cert_no: certNo,
        payment_date: whtDate,
        form_type: whtFormType,
        payee_name: whtPayee.trim(),
        payee_tax_id: whtTaxId.trim(),
        payee_address: whtAddr.trim() || null,
        income_type: whtIncome.trim(),
        gross_amount: gross,
        wht_rate: rate,
        wht_amount: whtAmt,
      });

      if (error) throw new Error(error.message);
      toast.success(`ออกหนังสือรับรอง 50 ทวิ (${certNo}) แล้ว`);
      setWhtPayee("");
      setWhtTaxId("");
      setWhtAddr("");
      setWhtGross("");
      await loadTaxData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ออก 50 ทวิ ไม่สำเร็จ");
    } finally {
      setSavingWht(false);
    }
  }

  function openEditPurchaseTax(p: PurchaseTaxRecord) {
    setEditingPt(p);
    setEditPtDate(p.tax_date);
    setEditPtInvNo(p.tax_invoice_no);
    setEditPtVendor(p.vendor_name);
    setEditPtVendorTaxId(p.vendor_tax_id ?? "");
    setEditPtDesc(p.description ?? "");
    setEditPtBeforeVat(String(p.before_vat));
  }

  async function handleUpdatePurchaseTax(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const before = Number(editPtBeforeVat);
    if (!supabase || !editingPt || !editPtInvNo.trim() || !editPtVendor.trim() || !before) {
      return;
    }

    setSavingEditPt(true);
    try {
      const vat = Number((before * 0.07).toFixed(2));
      const total = Number((before + vat).toFixed(2));

      const { error } = await supabase
        .from("purchase_tax_records")
        .update({
          tax_date: editPtDate,
          tax_invoice_no: editPtInvNo.trim(),
          vendor_name: editPtVendor.trim(),
          vendor_tax_id: editPtVendorTaxId.trim() || null,
          description: editPtDesc.trim() || null,
          before_vat: before,
          vat_amount: vat,
          total_amount: total,
        })
        .eq("id", editingPt.id);

      if (error) throw new Error(error.message);

      await logAudit({
        action: "edit_purchase_tax",
        entityType: "purchase_tax_records",
        entityId: editPtInvNo.trim(),
        details: `แก้ไขใบกำกับภาษีซื้อ ${editPtInvNo.trim()} (${editPtVendor.trim()}) ยอดรวม ${total}`,
      });

      toast.success("อัปเดตรายการภาษีซื้อแล้ว");
      setEditingPt(null);
      await loadTaxData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "แก้ไขภาษีซื้อไม่สำเร็จ");
    } finally {
      setSavingEditPt(false);
    }
  }

  function openEditWht(w: WhtCertificate) {
    setEditingWht(w);
    setEditWhtDate(w.payment_date);
    setEditWhtFormType(w.form_type);
    setEditWhtPayee(w.payee_name);
    setEditWhtTaxId(w.payee_tax_id);
    setEditWhtAddr(w.payee_address ?? "");
    setEditWhtIncome(w.income_type);
    setEditWhtGross(String(w.gross_amount));
    setEditWhtRate(String(w.wht_rate));
  }

  async function handleUpdateWht(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const gross = Number(editWhtGross);
    const rate = Number(editWhtRate);
    if (!supabase || !editingWht || !editWhtPayee.trim() || !editWhtTaxId.trim() || !gross) {
      return;
    }

    setSavingEditWht(true);
    try {
      const whtAmt = Number(((gross * rate) / 100).toFixed(2));

      const { error } = await supabase
        .from("wht_certificates")
        .update({
          payment_date: editWhtDate,
          form_type: editWhtFormType,
          payee_name: editWhtPayee.trim(),
          payee_tax_id: editWhtTaxId.trim(),
          payee_address: editWhtAddr.trim() || null,
          income_type: editWhtIncome.trim(),
          gross_amount: gross,
          wht_rate: rate,
          wht_amount: whtAmt,
        })
        .eq("id", editingWht.id);

      if (error) throw new Error(error.message);

      await logAudit({
        action: "edit_wht_certificate",
        entityType: "wht_certificates",
        entityId: editingWht.cert_no,
        details: `แก้ไข 50 ทวิ ${editingWht.cert_no} (${editWhtPayee.trim()}) ยอดหัก ${whtAmt}`,
      });

      toast.success(`อัปเดตหนังสือรับรอง 50 ทวิ (${editingWht.cert_no}) แล้ว`);
      setEditingWht(null);
      await loadTaxData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "แก้ไข 50 ทวิ ไม่สำเร็จ");
    } finally {
      setSavingEditWht(false);
    }
  }

  async function handleConfirmDelete() {
    const supabase = getSupabaseClient();
    if (!supabase || !deleteTarget) return;

    setDeleting(true);
    try {
      const table =
        deleteTarget.kind === "purchase_tax"
          ? "purchase_tax_records"
          : "wht_certificates";
      const { error } = await supabase.from(table).delete().eq("id", deleteTarget.id);
      if (error) throw new Error(error.message);

      await logAudit({
        action:
          deleteTarget.kind === "purchase_tax"
            ? "delete_purchase_tax"
            : "delete_wht_certificate",
        entityType: table,
        entityId: deleteTarget.id,
        details: `ลบรายการ ${deleteTarget.label}`,
      });

      toast.success(`ลบรายการ ${deleteTarget.label} เรียบร้อย`);
      setDeleteTarget(null);
      await loadTaxData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ลบรายการไม่สำเร็จ");
    } finally {
      setDeleting(false);
    }
  }

  const itemsByVisitId = useMemo(() => {
    const map = new Map<string, VisitItem[]>();
    for (const item of visitItems) {
      const list = map.get(item.visit_id) ?? [];
      list.push(item);
      map.set(item.visit_id, list);
    }
    return map;
  }, [visitItems]);

  async function handleExportAccountingExcel() {
    try {
      await exportMonthlyAccountingExcel({
        monthStr,
        settings,
        invoices,
        creditNotes,
        purchaseTaxes,
        whtList,
        taxIdOverrides,
      });
      toast.success(`ส่งออกไฟล์ Excel รายงานภาษีคลินิก_${monthStr}.xlsx (4 ชีต) แล้ว`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งออกไฟล์ Excel ไม่สำเร็จ");
    }
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      {/* Top Bar: Month Selector + Export */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <FileCheck2 className="h-5 w-5 text-[#0D9488]" />
          <h2 className="text-lg font-bold text-[#042130]">
            บัญชีและภาษีมูลค่าเพิ่ม
          </h2>
          <input
            type="month"
            aria-label="เลือกเดือนภาษี"
            value={monthStr}
            onChange={(e) => setMonthStr(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold text-[#042130]"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void loadTaxData()}
            disabled={loading || !configured}
            aria-label="รีเฟรช"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={invoices.length === 0}
            onClick={() => triggerPrint({ kind: "batch_monthly_invoices" })}
          >
            <Printer className="h-4 w-4" />
            พิมพ์บิลทั้งเดือน ({invoices.length})
          </Button>
          <Button type="button" size="sm" onClick={handleExportAccountingExcel}>
            <Download className="h-4 w-4" />
            Export Excel (.xlsx)
          </Button>
        </div>
      </div>

      {/* Monthly PP30 & WHT Summary Strip */}
      <section className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-[#535862]">ภาษีขายสุทธิ (เดือน {monthStr})</p>
          <p className="mt-1 text-xl font-bold text-[#0F766E]">
            {formatCurrencyTHB(netOutputVat)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#535862]">ภาษีซื้อ ({purchaseTaxes.length} บิล)</p>
          <p className="mt-1 text-xl font-bold text-[#042130]">
            {formatCurrencyTHB(totalInputVat)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#535862]">
            {pp30Net >= 0 ? "ภ.พ.30 ชำระเพิ่ม" : "ภ.พ.30 เครดิตยกไป"}
          </p>
          <p
            className={`mt-1 text-xl font-bold ${
              pp30Net > 0 ? "text-red-700" : "text-[#0F766E]"
            }`}
          >
            {formatCurrencyTHB(Math.abs(pp30Net))}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#535862]">หัก ณ ที่จ่าย (ภ.ง.ด.3/53)</p>
          <p className="mt-1 text-xl font-bold text-[#042130]">
            {formatCurrencyTHB(totalWhtAmount)}
          </p>
        </Card>
      </section>

      {/* 5 Clean Tabs */}
      <div className="no-print inline-flex flex-wrap rounded-[45px] border border-[#E5E5E5] bg-white p-1">
        {(
          [
            ["invoices", `ใบกำกับภาษี & ใบลดหนี้ (${invoices.length})`],
            ["output_vat", "รายงานภาษีขาย & ภ.พ.30"],
            ["input_vat", `รายงานภาษีซื้อ (${vatPurchaseTaxes.length})`],
            ["expenses", `ค่าใช้จ่ายทั่วไป (${nonVatExpenses.length})`],
            ["wht", `หัก ณ ที่จ่าย 50 ทวิ (${whtList.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`min-h-[40px] rounded-[45px] px-4 text-xs font-semibold sm:text-sm ${
              tab === k ? "bg-[#0F766E] text-white" : "text-[#535862] hover:text-[#042130]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!configured && (
        <div
          role="status"
          className="no-print flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>รอเชื่อมต่อฐานข้อมูลหรือเปิดโหมดทดลองเพื่อจัดการเอกสารภาษี</span>
        </div>
      )}

      {/* TAB 1: Full Tax Invoices & Credit Notes */}
      {tab === "invoices" && (
        <div className="no-print space-y-5">
          <Card>
            <CardHeader>
              <h3 className="text-sm font-bold text-[#042130]">
                รายการใบกำกับภาษีประจำเดือน {monthStr}
              </h3>
            </CardHeader>
            <CardBody>
              {invoices.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#666666]">
                  ยังไม่มีใบกำกับภาษีในเดือนนี้
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                        <th className="pb-2 pr-3">เลขที่ / วันที่</th>
                        <th className="pb-2 pr-3">ลูกค้า / เลขผู้เสียภาษี</th>
                        <th className="pb-2 pr-3 text-right">ก่อน VAT</th>
                        <th className="pb-2 pr-3 text-right">VAT 7%</th>
                        <th className="pb-2 pr-3 text-right">รวมสุทธิ</th>
                        <th className="pb-2 text-right">เอกสาร</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {invoices.map((inv) => {
                        const total = Number(inv.grand_total ?? 0);
                        const vat = Number(inv.vat_amount ?? 0);
                        const beforeVat = Number((total - vat).toFixed(2));
                        return (
                          <tr key={inv.id}>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <p className="font-bold text-[#042130]">{inv.invoice_no}</p>
                              <p className="text-[11px] text-[#666666]">
                                {formatThaiDate(inv.issued_at)}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3">
                              <p className="font-semibold text-[#042130]">
                                {inv.owners?.full_name ?? "ลูกค้าทั่วไป"}
                              </p>
                              <input
                                value={getCustomerTaxId(inv)}
                                onChange={(e) => updateCustomerTaxId(inv, e.target.value)}
                                placeholder="เลขผู้เสียภาษีลูกค้า 13 หลัก (จำให้อัตโนมัติ)"
                                className="mt-1 w-56 rounded border border-[#CCCCCC] px-2 py-1 text-[11px]"
                              />
                            </td>
                            <td className="py-2.5 pr-3 text-right">
                              {formatCurrencyTHB(beforeVat)}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-semibold text-[#0F766E]">
                              {formatCurrencyTHB(vat)}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-bold text-[#042130]">
                              {formatCurrencyTHB(total)}
                            </td>
                            <td className="py-2.5 whitespace-nowrap text-right">
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() =>
                                    triggerPrint({
                                      kind: "tax_invoice",
                                      invoice: inv,
                                      copyLabel: "ต้นฉบับ",
                                      customerTaxId: getCustomerTaxId(inv),
                                      customerBranch: "สำนักงานใหญ่",
                                    })
                                  }
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  พิมพ์ A4
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setCnModalInv(inv)}
                                >
                                  <FileMinus className="h-3.5 w-3.5" />
                                  ใบลดหนี้
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          {creditNotes.length > 0 && (
            <Card>
              <CardHeader>
                <h3 className="text-sm font-bold text-[#042130]">
                  ใบลดหนี้ที่ออกแล้ว ({creditNotes.length})
                </h3>
              </CardHeader>
              <CardBody>
                <div className="divide-y divide-[#E5E5E5] text-sm">
                  {creditNotes.map((cn) => (
                    <div
                      key={cn.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <span className="font-bold text-red-700">{cn.cn_no}</span>
                        <span className="ml-2 text-xs text-[#535862]">
                          อ้างอิง {cn.ref_invoice_no} · {cn.reason}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-red-700">
                          -{formatCurrencyTHB(Number(cn.total_amount))}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => triggerPrint({ kind: "credit_note", cn })}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          พิมพ์ CN
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: Output VAT Report (PP30) */}
      {tab === "output_vat" && (
        <Card className="no-print">
          <CardHeader>
            <div>
              <h3 className="text-sm font-bold text-[#042130]">
                รายงานภาษีขายประจำเดือน {monthStr} (สำหรับยื่น ภ.พ.30)
              </h3>
              <p className="text-xs text-[#666666]">
                {settings.clinic_name} · เลขผู้เสียภาษี {settings.tax_id || "-"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone="brand">
                ภาษีขายสุทธิ {formatCurrencyTHB(netOutputVat)}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => triggerPrint({ kind: "output_vat_report" })}
              >
                <Printer className="h-3.5 w-3.5" />
                พิมพ์ ภ.พ.30 (A4)
              </Button>
            </div>
          </CardHeader>
          <CardBody>
            {/* PP30 e-Filing Box-by-Box Summary */}
            <div className="mb-5 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#042130] sm:text-sm">
                  สรุปตัวเลขยื่นแบบ ภ.พ.30 (พร้อมกรอก e-Filing กรมสรรพากร)
                </h4>
                <span className="text-[11px] font-semibold text-[#0F766E]">
                  เดือนภาษี {monthStr}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg bg-white p-2.5">
                  <p className="text-[#535862]">1. ยอดขายเดือนนี้ (หักใบลดหนี้)</p>
                  <p className="mt-0.5 font-bold text-[#042130]">
                    {formatCurrencyTHB(netOutputBeforeVat)}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <p className="text-[#535862]">4. ยอดขายที่ต้องเสียภาษี (ฐานภาษีขาย)</p>
                  <p className="mt-0.5 font-bold text-[#042130]">
                    {formatCurrencyTHB(netOutputBeforeVat)}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <p className="text-[#535862]">5. ภาษีขายเดือนนี้ (7%)</p>
                  <p className="mt-0.5 font-bold text-[#0F766E]">
                    {formatCurrencyTHB(netOutputVat)}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <p className="text-[#535862]">6. ยอดซื้อที่มีสิทธิ์หักภาษี (ฐานภาษีซื้อ)</p>
                  <p className="mt-0.5 font-bold text-[#042130]">
                    {formatCurrencyTHB(totalInputBeforeVat)}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <p className="text-[#535862]">7. ภาษีซื้อเดือนนี้</p>
                  <p className="mt-0.5 font-bold text-[#042130]">
                    {formatCurrencyTHB(totalInputVat)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#042130]/15 bg-white p-2.5">
                  <p className="text-[#535862]">
                    {pp30Net >= 0
                      ? "8. ภาษีที่ต้องชำระเพิ่มเดือนนี้"
                      : "9. ภาษีที่ชำระเกิน (เครดิตยกไป)"}
                  </p>
                  <p
                    className={`mt-0.5 font-bold ${
                      pp30Net > 0 ? "text-red-700" : "text-[#0F766E]"
                    }`}
                  >
                    {formatCurrencyTHB(Math.abs(pp30Net))}
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                    <th className="pb-2 pr-3">ลำดับ</th>
                    <th className="pb-2 pr-3">วันที่</th>
                    <th className="pb-2 pr-3">เลขที่ใบกำกับภาษี</th>
                    <th className="pb-2 pr-3">ชื่อผู้ซื้อ</th>
                    <th className="pb-2 pr-3 text-right">ก่อน VAT</th>
                    <th className="pb-2 pr-3 text-right">VAT 7%</th>
                    <th className="pb-2 text-right">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5]">
                  {invoices.map((inv, idx) => {
                    const total = Number(inv.grand_total ?? 0);
                    const vat = Number(inv.vat_amount ?? 0);
                    return (
                      <tr key={inv.id}>
                        <td className="py-2.5 pr-3">{idx + 1}</td>
                        <td className="py-2.5 pr-3">{formatThaiDate(inv.issued_at)}</td>
                        <td className="py-2.5 pr-3 font-semibold">{inv.invoice_no}</td>
                        <td className="py-2.5 pr-3">
                          {inv.owners?.full_name ?? "ลูกค้าทั่วไป"}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {formatCurrencyTHB(Number((total - vat).toFixed(2)))}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-[#0F766E]">
                          {formatCurrencyTHB(vat)}
                        </td>
                        <td className="py-2.5 text-right">
                          <Badge
                            tone={inv.payment_status === "void" ? "danger" : "neutral"}
                          >
                            {PAYMENT_STATUS_TH[inv.payment_status] ?? inv.payment_status}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#042130] font-bold text-[#042130]">
                    <td colSpan={4} className="pt-3">
                      รวมยอดขายปกติ ({activeInvoices.length} ฉบับ)
                    </td>
                    <td className="pt-3 pr-3 text-right">
                      {formatCurrencyTHB(grossOutputBeforeVat)}
                    </td>
                    <td className="pt-3 pr-3 text-right text-[#0F766E]">
                      {formatCurrencyTHB(grossOutputVat)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* TAB 3: Input VAT (Purchase Tax) */}
      {tab === "input_vat" && (
        <div className="no-print space-y-5">
          <Card>
            <CardHeader>
              <h3 className="text-sm font-bold text-[#042130]">
                บันทึกใบกำกับภาษีซื้อ
              </h3>
            </CardHeader>
            <CardBody>
              <form
                onSubmit={handleAddPurchaseTax}
                className="grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-2">
                  <Input
                    required
                    type="date"
                    value={ptDate}
                    onChange={(e) => setPtDate(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    required
                    value={ptInvNo}
                    onChange={(e) => setPtInvNo(e.target.value)}
                    placeholder="เลขที่ใบกำกับ *"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    required
                    value={ptVendor}
                    onChange={(e) => setPtVendor(e.target.value)}
                    placeholder="ชื่อผู้ขาย / ซัพพลายเออร์ *"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    value={ptVendorTaxId}
                    onChange={(e) => setPtVendorTaxId(e.target.value)}
                    placeholder="เลขผู้เสียภาษี 13 หลัก"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={ptBeforeVat}
                    onChange={(e) => setPtBeforeVat(e.target.value)}
                    placeholder="ยอดก่อน VAT *"
                  />
                </div>
                <div className="sm:col-span-1">
                  <Button type="submit" disabled={savingPt || !configured} className="w-full">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <div className="sm:col-span-12">
                  <Input
                    value={ptDesc}
                    onChange={(e) => setPtDesc(e.target.value)}
                    placeholder="รายละเอียดสินค้า/ค่าใช้จ่าย (เช่น ซื้อวัคซีน, ค่าอุปกรณ์แพทย์)"
                  />
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-sm font-bold text-[#042130]">
                รายการภาษีซื้อประจำเดือน {monthStr}
              </h3>
              <div className="flex items-center gap-2">
                <Badge tone="neutral">
                  รวมก่อน VAT {formatCurrencyTHB(totalInputBeforeVat)} · VAT{" "}
                  {formatCurrencyTHB(totalInputVat)}
                </Badge>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => triggerPrint({ kind: "input_vat_report" })}
                >
                  <Printer className="h-3.5 w-3.5" />
                  พิมพ์รายงาน (A4)
                </Button>
              </div>
            </CardHeader>
            <CardBody>
              {vatPurchaseTaxes.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#666666]">
                  ยังไม่มีรายการภาษีซื้อ (มี VAT 7%) ในเดือนนี้
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                        <th className="pb-2 pr-3">วันที่</th>
                        <th className="pb-2 pr-3">เลขที่ใบกำกับ</th>
                        <th className="pb-2 pr-3">ผู้ขาย / เลขผู้เสียภาษี</th>
                        <th className="pb-2 pr-3 text-right">ก่อน VAT</th>
                        <th className="pb-2 pr-3 text-right">VAT 7%</th>
                        <th className="pb-2 pr-3 text-right">รวมสุทธิ</th>
                        <th className="pb-2 text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {vatPurchaseTaxes.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3">{formatThaiDate(p.tax_date)}</td>
                          <td className="py-2.5 pr-3 font-semibold">{p.tax_invoice_no}</td>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-[#042130]">{p.vendor_name}</p>
                            <p className="text-[11px] text-[#666666]">
                              {p.vendor_tax_id || "-"} {p.description ? `· ${p.description}` : ""}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            {formatCurrencyTHB(Number(p.before_vat))}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-[#0F766E]">
                            {formatCurrencyTHB(Number(p.vat_amount))}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-bold">
                            {formatCurrencyTHB(Number(p.total_amount))}
                          </td>
                          <td className="py-2.5 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openEditPurchaseTax(p)}
                                aria-label={`แก้ไข ${p.tax_invoice_no}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                แก้ไข
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "purchase_tax",
                                    id: p.id,
                                    label: `ใบกำกับภาษีซื้อ ${p.tax_invoice_no}`,
                                  })
                                }
                                aria-label={`ลบ ${p.tax_invoice_no}`}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* TAB 5: General Non-VAT Expenses */}
      {tab === "expenses" && (
        <div className="no-print space-y-5">
          <Card>
            <CardHeader>
              <div>
                <h3 className="text-sm font-bold text-[#042130]">
                  บันทึกค่าใช้จ่ายทั่วไป (ไม่มี VAT · ไม่นำไปคำนวณ ภ.พ.30)
                </h3>
                <p className="text-xs text-[#535862]">
                  เช่น เงินเดือนพนักงาน ค่าเช่าสถานที่ ค่าน้ำ-ค่าไฟ ค่าทำความสะอาด เพื่อส่งสำนักงานบัญชีปิดงบกำไรขาดทุน
                </p>
              </div>
            </CardHeader>
            <CardBody>
              <form
                onSubmit={handleAddNonVatExpense}
                className="grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-2">
                  <Input
                    required
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="เงินเดือน / ค่าแรงพนักงาน">เงินเดือน / ค่าแรงพนักงาน</option>
                    <option value="ค่าเช่าสถานที่">ค่าเช่าสถานที่</option>
                    <option value="ค่าน้ำ / ค่าไฟฟ้า / อินเทอร์เน็ต">ค่าน้ำ / ค่าไฟฟ้า / อินเทอร์เน็ต</option>
                    <option value="ค่าวัสดุสิ้นเปลือง (ไม่มี VAT)">ค่าวัสดุสิ้นเปลือง (ไม่มี VAT)</option>
                    <option value="ค่าการตลาด / โฆษณา">ค่าการตลาด / โฆษณา</option>
                    <option value="ค่าใช้จ่ายเบ็ดเตล็ดอื่นๆ">ค่าใช้จ่ายเบ็ดเตล็ดอื่นๆ</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <Input
                    required
                    value={expVendor}
                    onChange={(e) => setExpVendor(e.target.value)}
                    placeholder="ผู้รับเงิน / ร้านค้า *"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="จำนวนเงิน (บาท) *"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={savingExp || !configured} className="w-full">
                    <Plus className="h-4 w-4" />
                    บันทึก
                  </Button>
                </div>
                <div className="sm:col-span-12">
                  <Input
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
                  />
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-sm font-bold text-[#042130]">
                รายการค่าใช้จ่ายทั่วไปเดือน {monthStr} (รวม {formatCurrencyTHB(totalNonVatExpenses)})
              </h3>
            </CardHeader>
            <CardBody>
              {nonVatExpenses.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#666666]">
                  ยังไม่มีรายการค่าใช้จ่ายทั่วไปในเดือนนี้
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] text-xs text-[#666666]">
                        <th className="pb-2 pr-3">วันที่</th>
                        <th className="pb-2 pr-3">เลขที่อ้างอิง</th>
                        <th className="pb-2 pr-3">ผู้รับเงิน / หมวดหมู่</th>
                        <th className="pb-2 pr-3 text-right">จำนวนเงิน</th>
                        <th className="pb-2 text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {nonVatExpenses.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {formatThaiDate(p.tax_date)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-xs text-[#535862]">
                            {p.tax_invoice_no}
                          </td>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-[#042130]">{p.vendor_name}</p>
                            {p.description && (
                              <p className="text-[11px] text-[#535862]">{p.description}</p>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-bold text-[#042130]">
                            {formatCurrencyTHB(Number(p.total_amount))}
                          </td>
                          <td className="py-2.5 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "purchase_tax",
                                  id: p.id,
                                  label: `ค่าใช้จ่าย ${p.vendor_name}`,
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* TAB 4: WHT 50 ทวิ (PND 3 / 53) */}
      {tab === "wht" && (
        <div className="no-print space-y-5">
          <Card>
            <CardHeader>
              <h3 className="text-sm font-bold text-[#042130]">
                ออกหนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ)
              </h3>
            </CardHeader>
            <CardBody>
              <form
                onSubmit={handleAddWht}
                className="grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-2">
                  <Input
                    required
                    type="date"
                    value={whtDate}
                    onChange={(e) => setWhtDate(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <select
                    value={whtFormType}
                    onChange={(e) => setWhtFormType(e.target.value as WhtFormType)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2 text-xs font-semibold"
                  >
                    <option value="pnd3">ภ.ง.ด.3 (บุคคล)</option>
                    <option value="pnd53">ภ.ง.ด.53 (นิติบุคคล)</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <Input
                    required
                    value={whtPayee}
                    onChange={(e) => setWhtPayee(e.target.value)}
                    placeholder="ชื่อผู้รับเงิน *"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    required
                    value={whtTaxId}
                    onChange={(e) => setWhtTaxId(e.target.value)}
                    placeholder="เลขบัตรประชาชน / เลขผู้เสียภาษี *"
                  />
                </div>
                <div className="sm:col-span-2">
                  <select
                    value={whtRate}
                    onChange={(e) => setWhtRate(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2 text-xs font-semibold"
                  >
                    <option value="1">หัก 1% (ขนส่ง)</option>
                    <option value="2">หัก 2% (โฆษณา)</option>
                    <option value="3">หัก 3% (บริการ/แพทย์)</option>
                    <option value="5">หัก 5% (ค่าเช่า)</option>
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <Input
                    required
                    value={whtIncome}
                    onChange={(e) => setWhtIncome(e.target.value)}
                    placeholder="ประเภทเงินได้"
                  />
                </div>
                <div className="sm:col-span-4">
                  <Input
                    value={whtAddr}
                    onChange={(e) => setWhtAddr(e.target.value)}
                    placeholder="ที่อยู่ผู้รับเงิน"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={whtGross}
                    onChange={(e) => setWhtGross(e.target.value)}
                    placeholder="ยอดจ่าย *"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={savingWht || !configured} className="w-full">
                    <Plus className="h-4 w-4" />
                    ออก 50 ทวิ
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-sm font-bold text-[#042130]">
                รายการหัก ณ ที่จ่ายประจำเดือน {monthStr}
              </h3>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportRdPrep("pnd3")}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export ภ.ง.ด.3 (RD Prep)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportRdPrep("pnd53")}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export ภ.ง.ด.53 (RD Prep)
                </Button>
              </div>
            </CardHeader>
            <CardBody>
              {whtList.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#666666]">
                  ยังไม่มีรายการหัก ณ ที่จ่ายในเดือนนี้
                </p>
              ) : (
                <div className="divide-y divide-[#E5E5E5] text-sm">
                  {whtList.map((w) => (
                    <div
                      key={w.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#042130]">{w.cert_no}</span>
                          <Badge tone="neutral">
                            {w.form_type === "pnd3" ? "ภ.ง.ด.3" : "ภ.ง.ด.53"} ({w.wht_rate}%)
                          </Badge>
                        </div>
                        <p className="text-xs text-[#535862]">
                          {w.payee_name} ({w.payee_tax_id}) · {w.income_type}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-xs text-[#666666]">
                            จ่าย {formatCurrencyTHB(Number(w.gross_amount))}
                          </p>
                          <p className="font-bold text-[#0F766E]">
                            หัก {formatCurrencyTHB(Number(w.wht_amount))}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => triggerPrint({ kind: "wht", wht: w })}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          พิมพ์ 50 ทวิ
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditWht(w)}
                          aria-label={`แก้ไข ${w.cert_no}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          แก้ไข
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "wht",
                              id: w.id,
                              label: `50 ทวิ ${w.cert_no}`,
                            })
                          }
                          aria-label={`ลบ ${w.cert_no}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* Modal: Issue Credit Note */}
      {cnModalInv && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h4 className="text-base font-bold text-[#042130]">
                ออกใบลดหนี้ (CN) · อ้างอิง {cnModalInv.invoice_no}
              </h4>
              <button
                type="button"
                onClick={() => setCnModalInv(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleIssueCreditNote} className="mt-4 space-y-4">
              <p className="text-xs text-[#535862]">
                ยอดใบลดหนี้: <strong>{formatCurrencyTHB(Number(cnModalInv.grand_total))}</strong>{" "}
                (รวม VAT {formatCurrencyTHB(Number(cnModalInv.vat_amount))})
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  สาเหตุการออกใบลดหนี้ *
                </label>
                <Input
                  required
                  value={cnReason}
                  onChange={(e) => setCnReason(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCnModalInv(null)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingCn}>
                  {savingCn ? "กำลังบันทึก..." : "ยืนยันออกใบลดหนี้"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Purchase Tax Record */}
      {editingPt && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขรายการภาษีซื้อ"
        >
          <div className="sf-card w-full max-w-lg rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h4 className="text-base font-bold text-[#042130]">
                แก้ไขใบกำกับภาษีซื้อ
              </h4>
              <button
                type="button"
                onClick={() => setEditingPt(null)}
                aria-label="ปิด"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleUpdatePurchaseTax} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">วันที่ใบกำกับ *</label>
                  <Input
                    required
                    type="date"
                    value={editPtDate}
                    onChange={(e) => setEditPtDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">เลขที่ใบกำกับ *</label>
                  <Input
                    required
                    value={editPtInvNo}
                    onChange={(e) => setEditPtInvNo(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ผู้ขาย / ซัพพลายเออร์ *</label>
                  <Input
                    required
                    value={editPtVendor}
                    onChange={(e) => setEditPtVendor(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Tax ID 13 หลัก</label>
                  <Input
                    value={editPtVendorTaxId}
                    onChange={(e) => setEditPtVendorTaxId(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ยอดก่อน VAT (บาท) *</label>
                  <Input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={editPtBeforeVat}
                    onChange={(e) => setEditPtBeforeVat(e.target.value)}
                  />
                </div>
                <div className="flex flex-col justify-end rounded-lg bg-[#F6F9FA] px-3 py-2 text-xs">
                  <span className="text-[#666666]">VAT 7% คำนวณใหม่</span>
                  <span className="font-bold text-[#0F766E]">
                    {formatCurrencyTHB(Number(((Number(editPtBeforeVat) || 0) * 0.07).toFixed(2)))}
                  </span>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">รายละเอียด</label>
                <Input
                  value={editPtDesc}
                  onChange={(e) => setEditPtDesc(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingPt(null)}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingEditPt}>
                  {savingEditPt ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit WHT 50 ทวิ */}
      {editingWht && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขหนังสือรับรอง 50 ทวิ"
        >
          <div className="sf-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h4 className="text-base font-bold text-[#042130]">
                แก้ไข 50 ทวิ · {editingWht.cert_no}
              </h4>
              <button
                type="button"
                onClick={() => setEditingWht(null)}
                aria-label="ปิด"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateWht} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">วันที่จ่ายเงิน *</label>
                  <Input
                    required
                    type="date"
                    value={editWhtDate}
                    onChange={(e) => setEditWhtDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">แบบยื่น</label>
                  <select
                    value={editWhtFormType}
                    onChange={(e) => setEditWhtFormType(e.target.value as WhtFormType)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                  >
                    <option value="pnd3">ภ.ง.ด.3 (บุคคลธรรมดา)</option>
                    <option value="pnd53">ภ.ง.ด.53 (นิติบุคคล)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ชื่อผู้รับเงิน *</label>
                  <Input
                    required
                    value={editWhtPayee}
                    onChange={(e) => setEditWhtPayee(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">เลขบัตร / Tax ID *</label>
                  <Input
                    required
                    value={editWhtTaxId}
                    onChange={(e) => setEditWhtTaxId(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ประเภทเงินได้ *</label>
                <Input
                  required
                  value={editWhtIncome}
                  onChange={(e) => setEditWhtIncome(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ที่อยู่ผู้รับเงิน</label>
                <Input
                  value={editWhtAddr}
                  onChange={(e) => setEditWhtAddr(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">ยอดจ่าย (บาท) *</label>
                  <Input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={editWhtGross}
                    onChange={(e) => setEditWhtGross(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">อัตราหัก (%)</label>
                  <select
                    value={editWhtRate}
                    onChange={(e) => setEditWhtRate(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2 text-sm"
                  >
                    <option value="1">1%</option>
                    <option value="2">2%</option>
                    <option value="3">3%</option>
                    <option value="5">5%</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end rounded-lg bg-[#F6F9FA] px-3 py-2 text-xs">
                  <span className="text-[#666666]">ยอดหักใหม่</span>
                  <span className="font-bold text-[#0F766E]">
                    {formatCurrencyTHB(
                      Number(
                        (
                          ((Number(editWhtGross) || 0) * (Number(editWhtRate) || 0)) /
                          100
                        ).toFixed(2)
                      )
                    )}
                  </span>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingWht(null)}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingEditWht}>
                  {savingEditWht ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Delete Confirmation */}
      {deleteTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการลบรายการภาษี"
        >
          <div className="sf-card w-full max-w-sm rounded-2xl bg-white p-6">
            <h4 className="text-base font-bold text-red-700">ยืนยันการลบรายการ</h4>
            <p className="mt-2 text-xs text-[#535862]">
              ต้องการลบ <strong>{deleteTarget.label}</strong> ออกจากระบบใช่หรือไม่?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                variant="navy"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
              >
                {deleting ? "กำลังลบ..." : "ยืนยันลบ"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* OFFICIAL A4 PRINT TEMPLATES (Single, Batch Monthly, PP30, Input VAT, CN, 50 ทวิ) */}
      {printDoc && (
        <div className="hidden print:block">
          {printDoc.kind === "tax_invoice" && (
            <FullTaxInvoiceSheet
              invoice={printDoc.invoice}
              items={
                printDoc.invoice.visit_id
                  ? (itemsByVisitId.get(printDoc.invoice.visit_id) ?? [])
                  : []
              }
              settings={settings}
              copyLabel={printDoc.copyLabel}
              customerTaxId={printDoc.customerTaxId}
              customerBranch={printDoc.customerBranch}
            />
          )}

          {printDoc.kind === "batch_monthly_invoices" && (
            <div>
              {invoices.map((inv) => (
                <FullTaxInvoiceSheet
                  key={inv.id}
                  invoice={inv}
                  items={inv.visit_id ? (itemsByVisitId.get(inv.visit_id) ?? []) : []}
                  settings={settings}
                  copyLabel="สำเนา / ส่งสำนักงานบัญชี"
                  customerTaxId={taxIdOverrides[inv.id] ?? ""}
                />
              ))}
            </div>
          )}

          {printDoc.kind === "output_vat_report" && (
            <OutputVatReportSheet
              monthStr={monthStr}
              settings={settings}
              invoices={invoices}
            />
          )}

          {printDoc.kind === "input_vat_report" && (
            <InputVatReportSheet
              monthStr={monthStr}
              settings={settings}
              purchaseTaxes={purchaseTaxes}
            />
          )}

          {printDoc.kind === "credit_note" && (
            <CreditNoteSheet cn={printDoc.cn} settings={settings} />
          )}

          {printDoc.kind === "wht" && (
            <Wht50TawiSheet wht={printDoc.wht} settings={settings} />
          )}
        </div>
      )}
    </div>
  );
}
