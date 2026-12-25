import type ExcelJS from "exceljs";
import { PAYMENT_STATUS_TH } from "@/lib/labels";
import type {
  ClinicSettings,
  Invoice,
  Owner,
  PurchaseTaxRecord,
  TaxCreditNote,
  WhtCertificate,
} from "@/types/database";

interface InvoiceWithOwner extends Invoice {
  owners?: Pick<Owner, "full_name" | "phone" | "address"> | null;
}

const FONT_NAME = "Tahoma";
const NAVY_FILL = "FF042130";
const BLUE_FILL = "FF11567F";
const SOFT_BLUE_FILL = "FFECF1F5";
const ZEBRA_FILL = "FFF8FAFC";
const BORDER_COLOR = "FFCBD5E1";
const DARK_BORDER = "FF042130";
const MONEY_FMT = "#,##0.00";

function fmtDateDMY(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${Number(y) + 543}`;
}

function applySheetHeader(
  ws: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string
) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
  ws.views = [{ showGridLines: true }];

  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_FILL } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 30;

  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = { name: FONT_NAME, size: 10, color: { argb: "FF11567F" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT_BLUE_FILL } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 22;

  ws.getRow(3).height = 8;
}

function styleTableHeaderRow(row: ExcelJS.Row) {
  row.height = 26;
  row.eachCell((cell) => {
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE_FILL } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: DARK_BORDER } },
      bottom: { style: "medium", color: { argb: DARK_BORDER } },
      left: { style: "thin", color: { argb: BORDER_COLOR } },
      right: { style: "thin", color: { argb: BORDER_COLOR } },
    };
  });
}

function styleDataRow(
  row: ExcelJS.Row,
  rowIndex: number,
  moneyCols: number[],
  centerCols: number[] = []
) {
  row.height = 22;
  const isEven = rowIndex % 2 === 1;
  row.eachCell((cell, colNumber) => {
    cell.font = { name: FONT_NAME, size: 10, color: { argb: "FF101314" } };
    if (isEven) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_FILL } };
    }
    if (moneyCols.includes(colNumber)) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: "middle", horizontal: "right" };
    } else if (centerCols.includes(colNumber)) {
      cell.alignment = { vertical: "middle", horizontal: "center" };
    } else {
      cell.alignment = { vertical: "middle", horizontal: "left" };
    }
    cell.border = {
      top: { style: "thin", color: { argb: BORDER_COLOR } },
      bottom: { style: "thin", color: { argb: BORDER_COLOR } },
      left: { style: "thin", color: { argb: BORDER_COLOR } },
      right: { style: "thin", color: { argb: BORDER_COLOR } },
    };
  });
}

function styleTotalRow(row: ExcelJS.Row, moneyCols: number[]) {
  row.height = 25;
  row.eachCell((cell, colNumber) => {
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: "FF042130" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT_BLUE_FILL } };
    if (moneyCols.includes(colNumber)) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: "middle", horizontal: "right" };
    } else {
      cell.alignment = { vertical: "middle", horizontal: "right" };
    }
    cell.border = {
      top: { style: "thin", color: { argb: DARK_BORDER } },
      bottom: { style: "double", color: { argb: DARK_BORDER } },
      left: { style: "thin", color: { argb: BORDER_COLOR } },
      right: { style: "thin", color: { argb: BORDER_COLOR } },
    };
  });
}

export async function exportMonthlyAccountingExcel(params: {
  monthStr: string;
  settings: ClinicSettings;
  invoices: InvoiceWithOwner[];
  creditNotes: TaxCreditNote[];
  purchaseTaxes: PurchaseTaxRecord[];
  whtList: WhtCertificate[];
  taxIdOverrides: Record<string, string>;
}): Promise<void> {
  const {
    monthStr,
    settings,
    invoices,
    creditNotes,
    purchaseTaxes,
    whtList,
    taxIdOverrides,
  } = params;

  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = settings.clinic_name;
  wb.created = new Date();

  const subtitle = `สถานประกอบการ: ${settings.clinic_name}  |  เลขผู้เสียภาษี: ${settings.tax_id || "-"} (สำนักงานใหญ่)  |  ประจำเดือนภาษี: ${monthStr}`;

  // Calculations
  const paidInvoices = invoices.filter((i) => i.payment_status === "paid");
  const grossOutputTotal = paidInvoices.reduce((s, i) => s + Number(i.grand_total ?? 0), 0);
  const grossOutputVat = paidInvoices.reduce((s, i) => s + Number(i.vat_amount ?? 0), 0);
  const grossOutputBefore = Number((grossOutputTotal - grossOutputVat).toFixed(2));

  const cnVat = creditNotes.reduce((s, c) => s + Number(c.vat_amount ?? 0), 0);
  const cnBefore = creditNotes.reduce((s, c) => s + Number(c.before_vat ?? 0), 0);
  const netOutputVat = Number(Math.max(0, grossOutputVat - cnVat).toFixed(2));

  const vatPurchaseTaxes = purchaseTaxes.filter((p) => Number(p.vat_amount ?? 0) > 0);
  const nonVatExpenses = purchaseTaxes.filter((p) => Number(p.vat_amount ?? 0) === 0);

  const inputBefore = vatPurchaseTaxes.reduce((s, p) => s + Number(p.before_vat ?? 0), 0);
  const inputVat = vatPurchaseTaxes.reduce((s, p) => s + Number(p.vat_amount ?? 0), 0);
  const inputTotal = vatPurchaseTaxes.reduce((s, p) => s + Number(p.total_amount ?? 0), 0);
  const nonVatTotal = nonVatExpenses.reduce((s, p) => s + Number(p.total_amount ?? 0), 0);

  const pp30Net = Number((netOutputVat - inputVat).toFixed(2));
  const whtTotal = whtList.reduce((s, w) => s + Number(w.wht_amount ?? 0), 0);

  // =========================================================================
  // SHEET 1: สรุป_ภพ30
  // =========================================================================
  const wsSum = wb.addWorksheet("สรุป_ภพ30");
  wsSum.columns = [
    { width: 46 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
  ];
  applySheetHeader(
    wsSum,
    4,
    `สรุปรายงานภาษีประจำเดือน ${monthStr} (ส่งสำนักงานบัญชี / ยื่น ภ.พ.30)`,
    subtitle
  );

  const sumHead = wsSum.addRow([
    "รายการสรุปภาษีประจำเดือน",
    "มูลค่าก่อน VAT (บาท)",
    "ภาษีมูลค่าเพิ่ม 7% (บาท)",
    "ยอดรวมสุทธิ (บาท)",
  ]);
  styleTableHeaderRow(sumHead);

  const sumData: Array<[string, number | null, number | null, number | null]> = [
    ["1. ยอดขายและภาษีขายปกติ", grossOutputBefore, grossOutputVat, grossOutputTotal],
    ["2. หัก ใบลดหนี้ (Credit Note)", -cnBefore, -cnVat, -(cnBefore + cnVat)],
    [
      "3. ภาษีขายสุทธิประจำเดือน",
      Number((grossOutputBefore - cnBefore).toFixed(2)),
      netOutputVat,
      Number((grossOutputTotal - (cnBefore + cnVat)).toFixed(2)),
    ],
    ["4. ยอดซื้อและภาษีซื้อ (มี VAT 7%)", inputBefore, inputVat, inputTotal],
    ["5. รวมค่าใช้จ่ายทั่วไป (ไม่มี VAT · ไม่คำนวณ ภ.พ.30)", nonVatTotal, 0, nonVatTotal],
    ["6. รวมภาษีหัก ณ ที่จ่าย (ภ.ง.ด.3 / ภ.ง.ด.53)", null, whtTotal, null],
  ];

  sumData.forEach((vals, idx) => {
    const r = wsSum.addRow(vals);
    styleDataRow(r, idx, [2, 3, 4]);
  });

  const pp30Row = wsSum.addRow([
    pp30Net >= 0
      ? "สรุป ภ.พ.30: ภาษีมูลค่าเพิ่มที่ต้องชำระเพิ่ม"
      : "สรุป ภ.พ.30: ภาษีมูลค่าเพิ่มเครดิตยกไป",
    null,
    Math.abs(pp30Net),
    null,
  ]);
  styleTotalRow(pp30Row, [2, 3, 4]);
  pp30Row.getCell(1).alignment = { vertical: "middle", horizontal: "left" };

  // =========================================================================
  // SHEET 2: รายงานภาษีขาย
  // =========================================================================
  const wsOut = wb.addWorksheet("รายงานภาษีขาย");
  wsOut.columns = [
    { width: 8 },
    { width: 14 },
    { width: 22 },
    { width: 28 },
    { width: 20 },
    { width: 18 },
    { width: 16 },
    { width: 18 },
    { width: 14 },
  ];
  applySheetHeader(wsOut, 9, `รายงานภาษีขาย (Output VAT Report) ประจำเดือน ${monthStr}`, subtitle);

  const outHead = wsOut.addRow([
    "ลำดับ",
    "วัน/เดือน/ปี",
    "เลขที่ใบกำกับภาษี",
    "ชื่อผู้ซื้อสินค้า/ผู้รับบริการ",
    "เลขผู้เสียภาษีผู้ซื้อ",
    "มูลค่าก่อน VAT",
    "VAT 7%",
    "ยอดรวมสุทธิ",
    "สถานะ",
  ]);
  styleTableHeaderRow(outHead);

  invoices.forEach((inv, idx) => {
    const total = Number(inv.grand_total ?? 0);
    const vat = Number(inv.vat_amount ?? 0);
    const before = Number((total - vat).toFixed(2));
    const r = wsOut.addRow([
      idx + 1,
      fmtDateDMY(inv.issued_at),
      inv.invoice_no,
      inv.owners?.full_name ?? "ลูกค้าทั่วไป",
      taxIdOverrides[inv.id] || "-",
      before,
      vat,
      total,
      PAYMENT_STATUS_TH[inv.payment_status] ?? inv.payment_status,
    ]);
    styleDataRow(r, idx, [6, 7, 8], [1, 2, 5, 9]);
  });

  const outTotal = wsOut.addRow([
    "",
    "",
    "",
    "",
    `รวมปกติ (${paidInvoices.length} ฉบับ)`,
    grossOutputBefore,
    grossOutputVat,
    grossOutputTotal,
    "",
  ]);
  styleTotalRow(outTotal, [6, 7, 8]);

  // =========================================================================
  // SHEET 3: รายงานภาษีซื้อ
  // =========================================================================
  const wsIn = wb.addWorksheet("รายงานภาษีซื้อ");
  wsIn.columns = [
    { width: 8 },
    { width: 14 },
    { width: 20 },
    { width: 26 },
    { width: 20 },
    { width: 28 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];
  applySheetHeader(wsIn, 9, `รายงานภาษีซื้อ (Input VAT Report) ประจำเดือน ${monthStr}`, subtitle);

  const inHead = wsIn.addRow([
    "ลำดับ",
    "วัน/เดือน/ปี",
    "เลขที่ใบกำกับภาษี",
    "ชื่อผู้ขาย / ซัพพลายเออร์",
    "เลขผู้เสียภาษีผู้ขาย",
    "รายละเอียด",
    "มูลค่าก่อน VAT",
    "ภาษีซื้อ 7%",
    "ยอดรวมสุทธิ",
  ]);
  styleTableHeaderRow(inHead);

  vatPurchaseTaxes.forEach((p, idx) => {
    const r = wsIn.addRow([
      idx + 1,
      fmtDateDMY(p.tax_date),
      p.tax_invoice_no,
      p.vendor_name,
      p.vendor_tax_id || "-",
      p.description || "-",
      Number(p.before_vat),
      Number(p.vat_amount),
      Number(p.total_amount),
    ]);
    styleDataRow(r, idx, [7, 8, 9], [1, 2, 5]);
  });

  const inTotal = wsIn.addRow([
    "",
    "",
    "",
    "",
    "",
    `รวมภาษีซื้อ (${vatPurchaseTaxes.length} ฉบับ)`,
    inputBefore,
    inputVat,
    inputTotal,
  ]);
  styleTotalRow(inTotal, [7, 8, 9]);

  // =========================================================================
  // SHEET 3.5: ค่าใช้จ่ายทั่วไป_NonVAT
  // =========================================================================
  const wsExp = wb.addWorksheet("ค่าใช้จ่ายทั่วไป_NonVAT");
  wsExp.columns = [
    { width: 8 },
    { width: 14 },
    { width: 20 },
    { width: 28 },
    { width: 38 },
    { width: 18 },
  ];
  applySheetHeader(
    wsExp,
    6,
    `รายงานค่าใช้จ่ายทั่วไป (ไม่มี VAT) ประจำเดือน ${monthStr}`,
    subtitle
  );

  const expHead = wsExp.addRow([
    "ลำดับ",
    "วัน/เดือน/ปี",
    "เลขที่อ้างอิง",
    "ผู้รับเงิน / ร้านค้า",
    "หมวดหมู่ / รายละเอียด",
    "จำนวนเงิน (บาท)",
  ]);
  styleTableHeaderRow(expHead);

  nonVatExpenses.forEach((p, idx) => {
    const r = wsExp.addRow([
      idx + 1,
      fmtDateDMY(p.tax_date),
      p.tax_invoice_no,
      p.vendor_name,
      p.description || "-",
      Number(p.total_amount),
    ]);
    styleDataRow(r, idx, [6], [1, 2, 3]);
  });

  const expTotal = wsExp.addRow([
    "",
    "",
    "",
    "",
    `รวมค่าใช้จ่ายทั่วไป (${nonVatExpenses.length} รายการ)`,
    nonVatTotal,
  ]);
  styleTotalRow(expTotal, [6]);

  // =========================================================================
  // SHEET 4: หักณที่จ่าย_50ทวิ
  // =========================================================================
  const wsWht = wb.addWorksheet("หักณที่จ่าย_50ทวิ");
  wsWht.columns = [
    { width: 8 },
    { width: 20 },
    { width: 14 },
    { width: 12 },
    { width: 26 },
    { width: 18 },
    { width: 28 },
    { width: 16 },
    { width: 10 },
    { width: 16 },
  ];
  applySheetHeader(
    wsWht,
    10,
    `รายงานภาษีหัก ณ ที่จ่าย (ภ.ง.ด.3 / ภ.ง.ด.53) ประจำเดือน ${monthStr}`,
    subtitle
  );

  const whtHead = wsWht.addRow([
    "ลำดับ",
    "เลขที่ 50 ทวิ",
    "วันที่จ่าย",
    "แบบยื่น",
    "ชื่อผู้รับเงิน",
    "เลขผู้เสียภาษี",
    "ประเภทเงินได้",
    "จำนวนเงินที่จ่าย",
    "อัตรา %",
    "ภาษีที่หัก",
  ]);
  styleTableHeaderRow(whtHead);

  whtList.forEach((w, idx) => {
    const r = wsWht.addRow([
      idx + 1,
      w.cert_no,
      fmtDateDMY(w.payment_date),
      w.form_type === "pnd3" ? "ภ.ง.ด.3" : "ภ.ง.ด.53",
      w.payee_name,
      w.payee_tax_id,
      w.income_type,
      Number(w.gross_amount),
      Number(w.wht_rate),
      Number(w.wht_amount),
    ]);
    styleDataRow(r, idx, [8, 10], [1, 3, 4, 6, 9]);
  });

  const whtGrossSum = whtList.reduce((s, w) => s + Number(w.gross_amount), 0);
  const whtTotalRow = wsWht.addRow([
    "",
    "",
    "",
    "",
    "",
    "",
    `รวมหัก ณ ที่จ่าย (${whtList.length} ฉบับ)`,
    whtGrossSum,
    "",
    whtTotal,
  ]);
  styleTotalRow(whtTotalRow, [8, 10]);

  // Write styled buffer and trigger browser download
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `รายงานภาษีคลินิก_${monthStr}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
