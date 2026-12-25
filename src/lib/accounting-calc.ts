import type {
  Invoice,
  PurchaseTaxRecord,
  TaxCreditNote,
  WhtCertificate,
  WhtFormType,
} from "@/types/database";

export interface MonthlyPp30Summary {
  vatPurchaseTaxes: PurchaseTaxRecord[];
  nonVatExpenses: PurchaseTaxRecord[];
  activeInvoices: Invoice[];
  grossOutputVat: number;
  grossOutputTotal: number;
  grossOutputBeforeVat: number;
  totalCnBeforeVat: number;
  totalCnVat: number;
  netOutputBeforeVat: number;
  netOutputVat: number;
  totalInputVat: number;
  totalInputBeforeVat: number;
  totalNonVatExpenses: number;
  /** Output VAT minus Input VAT (positive = payable, negative = refundable/carry forward) */
  pp30Net: number;
  totalWhtAmount: number;
}

export function roundMoney(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

export function computeMonthlyPp30Summary(params: {
  invoices: Invoice[];
  creditNotes: TaxCreditNote[];
  purchaseTaxes: PurchaseTaxRecord[];
  whtList: WhtCertificate[];
}): MonthlyPp30Summary {
  const { invoices, creditNotes, purchaseTaxes, whtList } = params;

  const vatPurchaseTaxes = purchaseTaxes.filter(
    (p) => Number(p.vat_amount ?? 0) > 0
  );
  const nonVatExpenses = purchaseTaxes.filter(
    (p) => Number(p.vat_amount ?? 0) === 0
  );
  const activeInvoices = invoices.filter((i) => i.payment_status === "paid");

  const grossOutputVat = roundMoney(
    activeInvoices.reduce((s, i) => s + Number(i.vat_amount ?? 0), 0)
  );
  const grossOutputTotal = roundMoney(
    activeInvoices.reduce((s, i) => s + Number(i.grand_total ?? 0), 0)
  );
  const grossOutputBeforeVat = roundMoney(grossOutputTotal - grossOutputVat);

  const totalCnBeforeVat = roundMoney(
    creditNotes.reduce((s, c) => s + Number(c.before_vat ?? 0), 0)
  );
  const totalCnVat = roundMoney(
    creditNotes.reduce((s, c) => s + Number(c.vat_amount ?? 0), 0)
  );
  const netOutputBeforeVat = roundMoney(
    Math.max(0, grossOutputBeforeVat - totalCnBeforeVat)
  );
  const netOutputVat = roundMoney(Math.max(0, grossOutputVat - totalCnVat));

  const totalInputVat = roundMoney(
    vatPurchaseTaxes.reduce((s, p) => s + Number(p.vat_amount ?? 0), 0)
  );
  const totalInputBeforeVat = roundMoney(
    vatPurchaseTaxes.reduce((s, p) => s + Number(p.before_vat ?? 0), 0)
  );
  const totalNonVatExpenses = roundMoney(
    nonVatExpenses.reduce((s, p) => s + Number(p.total_amount ?? 0), 0)
  );

  const pp30Net = roundMoney(netOutputVat - totalInputVat);
  const totalWhtAmount = roundMoney(
    whtList.reduce((s, w) => s + Number(w.wht_amount ?? 0), 0)
  );

  return {
    vatPurchaseTaxes,
    nonVatExpenses,
    activeInvoices,
    grossOutputVat,
    grossOutputTotal,
    grossOutputBeforeVat,
    totalCnBeforeVat,
    totalCnVat,
    netOutputBeforeVat,
    netOutputVat,
    totalInputVat,
    totalInputBeforeVat,
    totalNonVatExpenses,
    pp30Net,
    totalWhtAmount,
  };
}

/**
 * Formats withholding tax rows as pipe-delimited text compatible with
 * the Thai Revenue Department RD Prep import utility.
 */
export function buildRdPrepLines(
  whtList: WhtCertificate[],
  formType: WhtFormType
): string[] {
  const rows = whtList.filter((w) => w.form_type === formType);
  return rows.map((w, idx) => {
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
      "1",
    ].join("|");
  });
}

export function calcVat7(beforeVat: number): { vat: number; total: number } {
  const base = roundMoney(Math.max(0, beforeVat));
  const vat = roundMoney(base * 0.07);
  return { vat, total: roundMoney(base + vat) };
}

export function calcWhtAmount(gross: number, ratePct: number): number {
  return roundMoney((Math.max(0, gross) * Math.max(0, ratePct)) / 100);
}
