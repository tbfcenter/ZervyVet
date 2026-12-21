import type { SupabaseClient } from "@supabase/supabase-js";
import { deductStockFEFO, restoreStockFromVoid } from "@/lib/inventory-fefo";
import { getBangkokStartOfDayIso, getBangkokTodayIso } from "@/lib/utils";
import type {
  Invoice,
  PaymentBreakdown,
  PaymentMethod,
  VisitItem,
} from "@/types/database";

function isMissingRpcOrColumnError(message?: string | null): boolean {
  const m = (message ?? "").toLowerCase();
  return (
    m.includes("could not find the function") ||
    m.includes("function public.") ||
    m.includes("does not exist") ||
    m.includes("schema cache") ||
    m.includes("payment_breakdown")
  );
}

/**
 * สร้างโครงสร้างสัดส่วนการรับชำระเงิน (เงินสด / โอน / บัตรเครดิต)
 * เพื่อให้การกระทบยอดปิดกะ (Shift Closing) แม่นยำ 100% แม้จ่ายแบบผสม (Split Payment)
 */
export function buildPaymentBreakdown(params: {
  paymentMethod: PaymentMethod;
  paidAmount: number;
  splitCash?: number;
  splitSecondMethod?: "transfer" | "credit_card";
}): PaymentBreakdown {
  const total = Math.max(0, Number(params.paidAmount.toFixed(2)));
  if (params.paymentMethod === "cash") {
    return { cash: total, transfer: 0, credit_card: 0 };
  }
  if (params.paymentMethod === "transfer") {
    return { cash: 0, transfer: total, credit_card: 0 };
  }
  if (params.paymentMethod === "credit_card") {
    return { cash: 0, transfer: 0, credit_card: total };
  }
  // mixed (Split Payment)
  const cashPart = Math.min(Math.max(0, Number((params.splitCash ?? 0).toFixed(2))), total);
  const remainder = Number(Math.max(0, total - cashPart).toFixed(2));
  const second = params.splitSecondMethod ?? "transfer";
  return {
    cash: cashPart,
    transfer: second === "transfer" ? remainder : 0,
    credit_card: second === "credit_card" ? remainder : 0,
  };
}

/**
 * ดึงยอดเงินแยกตามช่องทางชำระเงินจากใบเสร็จ (รองรับทั้งบิลใหม่ที่มี payment_breakdown และบิลเก่า)
 */
export function extractInvoiceChannelAmounts(inv: Invoice): PaymentBreakdown {
  const total = Math.max(0, Number(inv.paid_amount ?? 0));
  const bd = inv.payment_breakdown;
  if (
    bd &&
    typeof bd === "object" &&
    (typeof bd.cash === "number" ||
      typeof bd.transfer === "number" ||
      typeof bd.credit_card === "number")
  ) {
    return {
      cash: Number(bd.cash ?? 0),
      transfer: Number(bd.transfer ?? 0),
      credit_card: Number(bd.credit_card ?? 0),
    };
  }
  if (inv.payment_method === "cash") {
    return { cash: total, transfer: 0, credit_card: 0 };
  }
  if (inv.payment_method === "transfer") {
    return { cash: 0, transfer: total, credit_card: 0 };
  }
  return { cash: 0, transfer: 0, credit_card: total };
}

/**
 * ออกเลขรันเอกสารแบบ Atomic ผ่าน PostgreSQL RPC `next_doc_no`
 * พร้อม Fallback อัตโนมัติกรณีฐานข้อมูลยังไม่ได้รันไฟล์ migration_phase1_enterprise_security.sql
 */
export async function nextDocNo(
  supabase: SupabaseClient,
  options: {
    prefix: "VN" | "INV" | "POS" | "MEM" | "HN" | "EST" | "PO" | "CN" | "WHT" | "G";
    dateKey?: string | null;
    pad?: number;
    fallback?: () => Promise<string> | string;
  }
): Promise<string> {
  const pad = options.pad ?? 3;
  const dateKey = options.dateKey ?? null;

  if (typeof supabase.rpc === "function") {
    const { data, error } = await supabase.rpc("next_doc_no", {
      p_prefix: options.prefix,
      p_date_key: dateKey,
      p_pad: pad,
    });

    if (!error && typeof data === "string" && data.trim()) {
      return data.trim();
    }
    if (error && !isMissingRpcOrColumnError(error.message)) {
      throw new Error(error.message);
    }
  }

  if (options.fallback) {
    return await options.fallback();
  }

  // Generic safe fallback for VN when no custom fallback supplied
  if (options.prefix === "VN") {
    const yyyymmdd = dateKey || getBangkokTodayIso().replace(/-/g, "");
    const startOfDay = getBangkokStartOfDayIso();
    const { count } = await supabase
      .from("visits")
      .select("id", { count: "exact", head: true })
      .gte("created_at", startOfDay);
    return `VN-${yyyymmdd}-${String((count ?? 0) + 1).padStart(pad, "0")}`;
  }

  const stamp = String(Date.now()).slice(-pad);
  return dateKey
    ? `${options.prefix}-${dateKey}-${stamp}`
    : `${options.prefix}-${stamp}`;
}

export interface CheckoutVisitTxInput {
  visitId: string;
  ownerId: string;
  ownerDepositBalance: number;
  branchId: string | null;
  subtotal: number;
  memberDiscount: number;
  extraDiscount: number;
  vatAmount: number;
  grandTotal: number;
  depositUsed: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  paymentBreakdown: PaymentBreakdown;
  receiptType: "receipt" | "tax_invoice";
  issuedBy: string;
  slipUrl?: string | null;
  items: VisitItem[];
  fallbackSeqHint?: number;
}

/**
 * ปิดบิลห้องตรวจ + ตัดมัดจำ + ตัดสต็อก FEFO แบบ Atomic Transaction เดียว
 */
export async function checkoutVisitInvoiceTx(
  supabase: SupabaseClient,
  input: CheckoutVisitTxInput
): Promise<{ invoice: Invoice; warnings: string[]; usedAtomicRpc: boolean }> {
  const dateKey = getBangkokTodayIso().replace(/-/g, "");

  if (typeof supabase.rpc === "function") {
    const { data, error } = await supabase.rpc("checkout_visit_invoice_tx", {
      p_visit_id: input.visitId,
      p_branch_id: input.branchId,
      p_date_key: dateKey,
      p_subtotal: input.subtotal,
      p_member_discount: input.memberDiscount,
      p_extra_discount: input.extraDiscount,
      p_vat_amount: input.vatAmount,
      p_grand_total: input.grandTotal,
      p_deposit_used: input.depositUsed,
      p_paid_amount: input.paidAmount,
      p_payment_method: input.paymentMethod,
      p_receipt_type: input.receiptType,
      p_issued_by: input.issuedBy,
      p_payment_breakdown: input.paymentBreakdown,
      p_slip_url: input.slipUrl ?? null,
    });

    if (!error && data && typeof data === "object") {
      const payload = data as { invoice: Invoice; warnings?: string[] };
      return {
        invoice: payload.invoice,
        warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
        usedAtomicRpc: true,
      };
    }

    if (error && !isMissingRpcOrColumnError(error.message)) {
      throw new Error(error.message);
    }
  }

  // Graceful fallback when migration SQL has not yet been applied to remote Supabase
  const invNo = await nextDocNo(supabase, {
    prefix: "INV",
    dateKey,
    pad: 3,
    fallback: () =>
      `INV-${dateKey}-${String((input.fallbackSeqHint ?? 0) + 1).padStart(3, "0")}`,
  });

  const baseInsert: Record<string, unknown> = {
    branch_id: input.branchId,
    invoice_no: invNo,
    visit_id: input.visitId,
    owner_id: input.ownerId,
    subtotal: input.subtotal,
    member_discount: input.memberDiscount,
    extra_discount: input.extraDiscount,
    vat_amount: input.vatAmount,
    grand_total: input.grandTotal,
    deposit_used: input.depositUsed,
    paid_amount: input.paidAmount,
    payment_method: input.paymentMethod,
    payment_breakdown: input.paymentBreakdown,
    payment_status: "paid",
    receipt_type: input.receiptType,
    slip_url: input.slipUrl ?? null,
    issued_by: input.issuedBy,
  };

  let { data: invData, error: invErr } = await supabase
    .from("invoices")
    .insert(baseInsert)
    .select()
    .single();

  if (
    invErr &&
    (isMissingRpcOrColumnError(invErr.message) ||
      invErr.message.toLowerCase().includes("slip_url"))
  ) {
    const errLower = invErr.message.toLowerCase();
    if (errLower.includes("slip_url")) {
      delete baseInsert.slip_url;
    } else if (errLower.includes("payment_breakdown")) {
      delete baseInsert.payment_breakdown;
    } else {
      delete baseInsert.slip_url;
      delete baseInsert.payment_breakdown;
    }
    const retry = await supabase.from("invoices").insert(baseInsert).select().single();
    invData = retry.data;
    invErr = retry.error;
  }

  if (invErr || !invData) {
    throw new Error(invErr?.message || "บันทึกใบเสร็จไม่สำเร็จ");
  }

  await supabase
    .from("visits")
    .update({ status: "billed", updated_at: new Date().toISOString() })
    .eq("id", input.visitId);

  if (input.depositUsed > 0) {
    const nextDeposit = Number(
      Math.max(0, input.ownerDepositBalance - input.depositUsed).toFixed(2)
    );
    await supabase
      .from("owners")
      .update({ deposit_balance: nextDeposit })
      .eq("id", input.ownerId);

    await supabase.from("owner_deposits").insert({
      owner_id: input.ownerId,
      amount: -input.depositUsed,
      transaction_type: "deposit_use",
      ref_invoice_id: (invData as Invoice).id,
      payment_method: input.paymentMethod,
      note: `หักมัดจำใบเสร็จ ${invNo}`,
    });
  }

  const fefo = await deductStockFEFO(supabase, input.visitId, input.items);

  return {
    invoice: {
      ...(invData as Invoice),
      payment_breakdown: input.paymentBreakdown,
    },
    warnings: fefo.warnings,
    usedAtomicRpc: false,
  };
}

export interface PosCartItemPayload {
  product_id: string;
  item_name: string;
  category: VisitItem["category"];
  quantity: number;
  unit: string;
  unit_price: number;
}

export interface CheckoutPosTxInput {
  ownerId: string | null;
  customerNameFallback: string;
  branchId: string | null;
  subtotal: number;
  memberDiscount: number;
  extraDiscount: number;
  vatAmount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  paymentBreakdown: PaymentBreakdown;
  receiptType: "receipt" | "tax_invoice";
  issuedBy: string;
  items: PosCartItemPayload[];
}

/**
 * ปิดบิลขายหน้าร้าน ปลีก/ส่ง (POS) + ตัดสต็อก FEFO แบบ Atomic Transaction เดียว
 */
export async function checkoutPosInvoiceTx(
  supabase: SupabaseClient,
  input: CheckoutPosTxInput
): Promise<{
  invoice: Invoice;
  customerName: string;
  warnings: string[];
  usedAtomicRpc: boolean;
}> {
  const dateKey = getBangkokTodayIso().replace(/-/g, "");

  if (typeof supabase.rpc === "function") {
    const { data, error } = await supabase.rpc("checkout_pos_invoice_tx", {
      p_owner_id: input.ownerId,
      p_branch_id: input.branchId,
      p_date_key: dateKey,
      p_subtotal: input.subtotal,
      p_member_discount: input.memberDiscount,
      p_extra_discount: input.extraDiscount,
      p_vat_amount: input.vatAmount,
      p_grand_total: input.grandTotal,
      p_payment_method: input.paymentMethod,
      p_receipt_type: input.receiptType,
      p_issued_by: input.issuedBy,
      p_items: input.items,
      p_payment_breakdown: input.paymentBreakdown,
    });

    if (!error && data && typeof data === "object") {
      const payload = data as {
        invoice: Invoice;
        customer_name?: string;
        warnings?: string[];
      };
      return {
        invoice: payload.invoice,
        customerName: payload.customer_name || input.customerNameFallback,
        warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
        usedAtomicRpc: true,
      };
    }

    if (error && !isMissingRpcOrColumnError(error.message)) {
      throw new Error(error.message);
    }
  }

  // Fallback path if SQL migration not yet run
  let ownerIdToUse = input.ownerId;
  let customerName = input.customerNameFallback;

  if (!ownerIdToUse) {
    const { data: existingWalkin } = await supabase
      .from("owners")
      .select("id, full_name")
      .eq("member_code", "MEM-WALKIN")
      .maybeSingle();

    if (existingWalkin?.id) {
      ownerIdToUse = existingWalkin.id;
      customerName = existingWalkin.full_name;
    } else {
      const { data: createdWalkin, error: walkErr } = await supabase
        .from("owners")
        .insert({
          member_code: "MEM-WALKIN",
          full_name: "ลูกค้าทั่วไป (หน้าร้าน)",
          phone: "000-000-0000",
          member_tier: "standard",
          discount_percent: 0,
          deposit_balance: 0,
        })
        .select("id, full_name")
        .single();
      if (walkErr || !createdWalkin) {
        throw new Error(walkErr?.message || "ไม่สามารถสร้างรหัสลูกค้าหน้าร้านได้");
      }
      ownerIdToUse = createdWalkin.id;
      customerName = createdWalkin.full_name;
    }
  }

  const invNo = await nextDocNo(supabase, {
    prefix: "POS",
    dateKey,
    pad: 3,
    fallback: async () => {
      const startOfDay = getBangkokStartOfDayIso();
      const { count } = await supabase
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .gte("issued_at", startOfDay);
      return `POS-${dateKey}-${String((count ?? 0) + 1).padStart(3, "0")}`;
    },
  });

  const baseInsert: Record<string, unknown> = {
    branch_id: input.branchId,
    invoice_no: invNo,
    visit_id: null,
    owner_id: ownerIdToUse,
    subtotal: input.subtotal,
    member_discount: input.memberDiscount,
    extra_discount: input.extraDiscount,
    vat_amount: input.vatAmount,
    grand_total: input.grandTotal,
    deposit_used: 0,
    paid_amount: input.grandTotal,
    payment_method: input.paymentMethod,
    payment_breakdown: input.paymentBreakdown,
    payment_status: "paid",
    receipt_type: input.receiptType,
    issued_by: input.issuedBy,
  };

  let { data: invData, error: invErr } = await supabase
    .from("invoices")
    .insert(baseInsert)
    .select()
    .single();

  if (invErr && isMissingRpcOrColumnError(invErr.message)) {
    delete baseInsert.payment_breakdown;
    const retry = await supabase.from("invoices").insert(baseInsert).select().single();
    invData = retry.data;
    invErr = retry.error;
  }

  if (invErr || !invData) {
    throw new Error(invErr?.message || "บันทึกใบเสร็จหน้าร้านไม่สำเร็จ");
  }

  const inv = invData as Invoice;
  const syntheticItems: VisitItem[] = input.items.map((c) => ({
    id: c.product_id,
    visit_id: inv.id,
    product_id: c.product_id,
    item_name: c.item_name,
    category: c.category,
    quantity: c.quantity,
    unit: c.unit,
    unit_price: c.unit_price,
    discount_amount: 0,
    total_price: Number((c.unit_price * c.quantity).toFixed(2)),
    usage_instruction: null,
    dosage_note: null,
    created_at: new Date().toISOString(),
  }));

  const fefo = await deductStockFEFO(supabase, inv.id, syntheticItems);

  return {
    invoice: { ...inv, payment_breakdown: input.paymentBreakdown },
    customerName,
    warnings: fefo.warnings,
    usedAtomicRpc: false,
  };
}

/**
 * ยกเลิกบิล (Void) + คืนสต็อก FEFO + คืนเงินมัดจำ แบบ Atomic Transaction เดียว (เฉพาะผู้บริหาร)
 */
export async function voidInvoiceTx(
  supabase: SupabaseClient,
  invoice: Invoice,
  voidReason: string
): Promise<{ restoredCount: number; usedAtomicRpc: boolean }> {
  const cleanReason = voidReason.trim();
  if (!cleanReason) {
    throw new Error("กรุณาระบุเหตุผลการยกเลิกบิล");
  }

  if (typeof supabase.rpc === "function") {
    const { data, error } = await supabase.rpc("void_invoice_tx", {
      p_invoice_id: invoice.id,
      p_void_reason: cleanReason,
    });

    if (!error && data && typeof data === "object") {
      const payload = data as { restored_count?: number };
      return {
        restoredCount: Number(payload.restored_count ?? 0),
        usedAtomicRpc: true,
      };
    }

    if (error && !isMissingRpcOrColumnError(error.message)) {
      throw new Error(error.message);
    }
  }

  // Fallback path if SQL migration not yet run
  const { error } = await supabase
    .from("invoices")
    .update({
      payment_status: "void",
      void_reason: cleanReason,
    })
    .eq("id", invoice.id);

  if (error) throw new Error(error.message);

  const stockRefId = invoice.visit_id ?? invoice.id;
  const restoredCount = await restoreStockFromVoid(
    supabase,
    stockRefId,
    invoice.invoice_no
  );

  if (Number(invoice.deposit_used ?? 0) > 0 && invoice.owner_id) {
    const refundDep = Number(invoice.deposit_used);
    const { data: ownRow } = await supabase
      .from("owners")
      .select("id, deposit_balance")
      .eq("id", invoice.owner_id)
      .maybeSingle();
    if (ownRow) {
      const curDep = Number((ownRow as { deposit_balance: number }).deposit_balance ?? 0);
      await supabase
        .from("owners")
        .update({ deposit_balance: Number((curDep + refundDep).toFixed(2)) })
        .eq("id", invoice.owner_id);
      await supabase.from("owner_deposits").insert({
        owner_id: invoice.owner_id,
        amount: refundDep,
        transaction_type: "deposit_in",
        ref_invoice_id: invoice.id,
        payment_method: invoice.payment_method,
        note: `คืนเงินมัดจำจากการยกเลิกบิล ${invoice.invoice_no}`,
      });
    }
  }

  return { restoredCount, usedAtomicRpc: false };
}
