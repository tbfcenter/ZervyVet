import type {
  ClinicSettings,
  DrugControlClass,
  Product,
  StockMovement,
} from "@/types/database";
import { formatThaiDate } from "@/lib/utils";

const MOVEMENT_TYPE_TH: Record<string, string> = {
  in: "รับเข้าคลัง",
  out_visit: "จ่ายออกเคส/ขาย",
  adjust: "ปรับยอดนับสต็อก",
  return: "รับคืน (ยกเลิกบิล)",
  expired: "ตัดชำรุด/หมดอายุ",
};

export const DRUG_CONTROL_LABEL: Record<DrugControlClass, string> = {
  general: "ยาทั่วไป",
  dangerous: "ยาอันตราย (ข.ย.10)",
  special_control: "ยาควบคุมพิเศษ (ข.ย.11)",
};

export type KhorYorFormCode =
  | "all"
  | "khoryor9"
  | "khoryor10"
  | "khoryor11"
  | "khoryor13";

export const KHOR_YOR_FORMS: Array<{
  code: KhorYorFormCode;
  label: string;
  desc: string;
}> = [
  { code: "all", label: "รวมทุกแบบ", desc: "ยา วัคซีน และเวชภัณฑ์ที่ติดตามสต็อกทั้งหมด" },
  { code: "khoryor9", label: "ข.ย. 9", desc: "บัญชีรับ-จ่ายยาและเวชภัณฑ์ทั่วไป" },
  { code: "khoryor10", label: "ข.ย. 10", desc: "บัญชีการขายยาอันตราย" },
  { code: "khoryor11", label: "ข.ย. 11", desc: "บัญชีการขายยาควบคุมพิเศษ" },
  { code: "khoryor13", label: "ข.ย. 13", desc: "บัญชีชีววัตถุ / วัคซีนและยาที่ต้องคุมล็อต" },
];

export interface KhorYorRow {
  productId: string;
  sku: string;
  name: string;
  category: string;
  productCategory: Product["category"];
  drugControlClass: DrugControlClass;
  drugControlLabel: string;
  fdaRegNo: string;
  unit: string;
  totalIn: number;
  totalOut: number;
  totalReturn: number;
  totalAdjust: number;
  currentStock: number;
}

export function filterKhorYorRows(
  rows: KhorYorRow[],
  form: KhorYorFormCode
): KhorYorRow[] {
  if (form === "all") return rows;
  if (form === "khoryor10") {
    return rows.filter((r) => r.drugControlClass === "dangerous");
  }
  if (form === "khoryor11") {
    return rows.filter((r) => r.drugControlClass === "special_control");
  }
  if (form === "khoryor13") {
    return rows.filter(
      (r) =>
        r.productCategory === "vaccine" || r.drugControlClass === "special_control"
    );
  }
  // khoryor9: general medicine / supply register
  return rows.filter(
    (r) =>
      r.drugControlClass === "general" &&
      (r.productCategory === "medicine" || r.productCategory === "supply")
  );
}

export function buildKhorYorSummary(
  products: Product[],
  movements: StockMovement[]
): KhorYorRow[] {
  const regulatedProducts = products.filter(
    (p) =>
      p.is_track_stock &&
      (p.category === "medicine" ||
        p.category === "vaccine" ||
        p.category === "supply")
  );
  const byProd = new Map<string, StockMovement[]>();
  for (const mv of movements) {
    if (!byProd.has(mv.product_id)) byProd.set(mv.product_id, []);
    byProd.get(mv.product_id)!.push(mv);
  }

  return regulatedProducts.map((p) => {
    const list = byProd.get(p.id) ?? [];
    let totalIn = 0;
    let totalOut = 0;
    let totalReturn = 0;
    let totalAdjust = 0;

    for (const mv of list) {
      const q = Number(mv.qty_change ?? 0);
      if (mv.movement_type === "in") totalIn += Math.abs(q);
      else if (mv.movement_type === "out_visit" || mv.movement_type === "expired")
        totalOut += Math.abs(q);
      else if (mv.movement_type === "return") totalReturn += Math.abs(q);
      else if (mv.movement_type === "adjust") totalAdjust += q;
    }

    const controlClass: DrugControlClass =
      p.drug_control_class === "dangerous" ||
      p.drug_control_class === "special_control"
        ? p.drug_control_class
        : "general";

    return {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      category:
        p.category === "vaccine"
          ? "วัคซีน/ชีววัตถุ"
          : p.category === "medicine"
            ? "ยาควบคุม/ยารักษา"
            : "เวชภัณฑ์",
      productCategory: p.category,
      drugControlClass: controlClass,
      drugControlLabel: DRUG_CONTROL_LABEL[controlClass],
      fdaRegNo: (p.fda_reg_no ?? "").trim() || "-",
      unit: p.base_unit,
      totalIn: Number(totalIn.toFixed(2)),
      totalOut: Number(totalOut.toFixed(2)),
      totalReturn: Number(totalReturn.toFixed(2)),
      totalAdjust: Number(totalAdjust.toFixed(2)),
      currentStock: Number(p.stock_qty ?? 0),
    };
  });
}

function appendSummarySheet(
  wb: import("exceljs").Workbook,
  sheetName: string,
  title: string,
  settings: ClinicSettings,
  startDate: string,
  endDate: string,
  rows: KhorYorRow[]
) {
  const s = wb.addWorksheet(sheetName);
  s.mergeCells("A1:K1");
  s.getCell("A1").value = `${title} — ${settings.clinic_name || "Zervy Vet"}`;
  s.getCell("A1").font = {
    name: "Tahoma",
    size: 13,
    bold: true,
    color: { argb: "FF042130" },
  };
  s.getCell("A1").alignment = { horizontal: "center" };

  s.mergeCells("A2:K2");
  s.getCell("A2").value = `ที่อยู่: ${settings.address || "-"} | Tax ID: ${
    settings.tax_id || "-"
  } | งวดวันที่: ${formatThaiDate(startDate)} ถึง ${formatThaiDate(endDate)}`;
  s.getCell("A2").font = { name: "Tahoma", size: 10, color: { argb: "FF535862" } };
  s.getCell("A2").alignment = { horizontal: "center" };

  s.addRow([]);
  const header = s.addRow([
    "รหัส (SKU)",
    "ชื่อยา / วัคซีน",
    "เลขทะเบียนตำรับยา",
    "ระดับการควบคุม",
    "ประเภท",
    "หน่วยนับ",
    "รับเข้า",
    "จ่ายออก/หมดอายุ",
    "รับคืน",
    "ปรับยอด",
    "คงเหลือปัจจุบัน",
  ]);
  header.font = { name: "Tahoma", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF042130" } };
  header.alignment = { horizontal: "center", vertical: "middle" };

  for (const r of rows) {
    const row = s.addRow([
      r.sku,
      r.name,
      r.fdaRegNo,
      r.drugControlLabel,
      r.category,
      r.unit,
      r.totalIn,
      r.totalOut,
      r.totalReturn,
      r.totalAdjust,
      r.currentStock,
    ]);
    row.font = { name: "Tahoma", size: 10 };
  }

  s.columns = [
    { width: 14 },
    { width: 30 },
    { width: 18 },
    { width: 22 },
    { width: 16 },
    { width: 10 },
    { width: 11 },
    { width: 15 },
    { width: 10 },
    { width: 11 },
    { width: 15 },
  ];
}

export async function exportKhorYorExcel(params: {
  settings: ClinicSettings;
  startDate: string;
  endDate: string;
  products: Product[];
  movements: StockMovement[];
  formFilter?: KhorYorFormCode;
}) {
  // Dynamically import ExcelJS so it stays out of initial route bundles
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = params.settings.clinic_name || "Zervy Vet";
  wb.created = new Date();

  const allSummary = buildKhorYorSummary(params.products, params.movements);
  const selectedForm = params.formFilter ?? "all";
  const prodMap = new Map(params.products.map((p) => [p.id, p]));

  if (selectedForm === "all") {
    appendSummarySheet(
      wb,
      "สรุปรวม ข.ย.",
      "บัญชีรับ-จ่ายยาและเวชภัณฑ์ (รวม ข.ย. 9/10/11/13)",
      params.settings,
      params.startDate,
      params.endDate,
      allSummary
    );
    appendSummarySheet(
      wb,
      "ข.ย.9 ยาทั่วไป",
      "แบบ ข.ย.9 — บัญชีรับ-จ่ายยาทั่วไป/เวชภัณฑ์",
      params.settings,
      params.startDate,
      params.endDate,
      filterKhorYorRows(allSummary, "khoryor9")
    );
    appendSummarySheet(
      wb,
      "ข.ย.10 ยาอันตราย",
      "แบบ ข.ย.10 — บัญชีการขายยาอันตราย",
      params.settings,
      params.startDate,
      params.endDate,
      filterKhorYorRows(allSummary, "khoryor10")
    );
    appendSummarySheet(
      wb,
      "ข.ย.11 ควบคุมพิเศษ",
      "แบบ ข.ย.11 — บัญชีการขายยาควบคุมพิเศษ",
      params.settings,
      params.startDate,
      params.endDate,
      filterKhorYorRows(allSummary, "khoryor11")
    );
    appendSummarySheet(
      wb,
      "ข.ย.13 วัคซีน-ชีววัตถุ",
      "แบบ ข.ย.13 — บัญชีวัคซีน/ชีววัตถุและยาคุมล็อต",
      params.settings,
      params.startDate,
      params.endDate,
      filterKhorYorRows(allSummary, "khoryor13")
    );
  } else {
    const meta = KHOR_YOR_FORMS.find((f) => f.code === selectedForm);
    appendSummarySheet(
      wb,
      meta?.label ?? "บัญชี ข.ย.",
      `แบบ ${meta?.label ?? "ข.ย."} — ${meta?.desc ?? ""}`,
      params.settings,
      params.startDate,
      params.endDate,
      filterKhorYorRows(allSummary, selectedForm)
    );
  }

  // Movement detail sheet
  const allowedIds = new Set(
    filterKhorYorRows(allSummary, selectedForm).map((r) => r.productId)
  );
  const sLog = wb.addWorksheet("รายละเอียดเคลื่อนไหวรายวัน");
  const h2 = sLog.addRow([
    "วันที่-เวลา",
    "รหัส (SKU)",
    "ชื่อยา / วัคซีน",
    "เลขทะเบียนยา",
    "ระดับการควบคุม",
    "ประเภทรายการ",
    "จำนวน (+/-)",
    "หน่วย",
    "อ้างอิง/หมายเหตุ",
  ]);
  h2.font = { name: "Tahoma", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  h2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };

  for (const mv of params.movements) {
    if (!allowedIds.has(mv.product_id)) continue;
    const prod = prodMap.get(mv.product_id);
    const controlClass: DrugControlClass =
      prod?.drug_control_class === "dangerous" ||
      prod?.drug_control_class === "special_control"
        ? prod.drug_control_class
        : "general";
    const row = sLog.addRow([
      formatThaiDate(mv.created_at),
      prod?.sku ?? "-",
      prod?.name ?? mv.product_id,
      prod?.fda_reg_no ?? "-",
      DRUG_CONTROL_LABEL[controlClass],
      MOVEMENT_TYPE_TH[mv.movement_type] ?? mv.movement_type,
      Number(mv.qty_change ?? 0),
      prod?.base_unit ?? "-",
      mv.note || mv.ref_type || "-",
    ]);
    row.font = { name: "Tahoma", size: 10 };
  }

  sLog.columns = [
    { width: 18 },
    { width: 14 },
    { width: 30 },
    { width: 18 },
    { width: 22 },
    { width: 18 },
    { width: 12 },
    { width: 10 },
    { width: 40 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `KhorYor_${selectedForm}_${params.startDate}_${params.endDate}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
