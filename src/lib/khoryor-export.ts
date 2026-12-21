import ExcelJS from "exceljs";
import type { ClinicSettings, Product, StockMovement } from "@/types/database";
import { formatThaiDate } from "@/lib/utils";

const MOVEMENT_TYPE_TH: Record<string, string> = {
  in: "รับเข้าคลัง",
  out_visit: "จ่ายออกเคส/ขาย",
  adjust: "ปรับยอดนับสต็อก",
  return: "รับคืน (ยกเลิกบิล)",
  expired: "ตัดชำรุด/หมดอายุ",
};

export interface KhorYorRow {
  productId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  totalIn: number;
  totalOut: number;
  totalReturn: number;
  totalAdjust: number;
  currentStock: number;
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
      unit: p.base_unit,
      totalIn: Number(totalIn.toFixed(2)),
      totalOut: Number(totalOut.toFixed(2)),
      totalReturn: Number(totalReturn.toFixed(2)),
      totalAdjust: Number(totalAdjust.toFixed(2)),
      currentStock: Number(p.stock_qty ?? 0),
    };
  });
}

export async function exportKhorYorExcel(params: {
  settings: ClinicSettings;
  startDate: string;
  endDate: string;
  products: Product[];
  movements: StockMovement[];
}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = params.settings.clinic_name || "Zervy Vet";
  wb.created = new Date();

  const summaryRows = buildKhorYorSummary(params.products, params.movements);
  const prodMap = new Map(params.products.map((p) => [p.id, p]));

  // Sheet 1: สรุปบัญชีรับ-จ่ายยาควบคุม (ข.ย.)
  const s1 = wb.addWorksheet("สรุปบัญชี ข.ย.");
  s1.mergeCells("A1:I1");
  s1.getCell("A1").value = `บัญชีรับ-จ่ายยาควบคุม / วัคซีนและเวชภัณฑ์ (แบบ ข.ย.) — ${
    params.settings.clinic_name || "Zervy Vet"
  }`;
  s1.getCell("A1").font = { name: "Tahoma", size: 14, bold: true, color: { argb: "FF042130" } };
  s1.getCell("A1").alignment = { horizontal: "center" };

  s1.mergeCells("A2:I2");
  s1.getCell("A2").value = `ที่อยู่: ${params.settings.address || "-"} | เลขประจำตัวผู้เสียภาษี: ${
    params.settings.tax_id || "-"
  } | งวดวันที่: ${formatThaiDate(params.startDate)} ถึง ${formatThaiDate(params.endDate)}`;
  s1.getCell("A2").font = { name: "Tahoma", size: 10, color: { argb: "FF535862" } };
  s1.getCell("A2").alignment = { horizontal: "center" };

  s1.addRow([]);
  const h1 = s1.addRow([
    "รหัส (SKU)",
    "ชื่อยา / วัคซีน",
    "ประเภท",
    "หน่วยนับ",
    "รับเข้า",
    "จ่ายออก/หมดอายุ",
    "รับคืน",
    "ปรับยอด",
    "คงเหลือปัจจุบัน",
  ]);
  h1.font = { name: "Tahoma", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  h1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF042130" } };
  h1.alignment = { horizontal: "center", vertical: "middle" };

  for (const r of summaryRows) {
    const row = s1.addRow([
      r.sku,
      r.name,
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

  s1.columns = [
    { width: 14 },
    { width: 32 },
    { width: 18 },
    { width: 10 },
    { width: 12 },
    { width: 16 },
    { width: 12 },
    { width: 12 },
    { width: 16 },
  ];

  // Sheet 2: รายการเคลื่อนไหวรายวัน (Movement Log)
  const s2 = wb.addWorksheet("รายละเอียดเคลื่อนไหวรายวัน");
  const h2 = s2.addRow([
    "วันที่-เวลา",
    "รหัส (SKU)",
    "ชื่อยา / วัคซีน",
    "ประเภทรายการ",
    "จำนวน (+/-)",
    "หน่วย",
    "อ้างอิง/หมายเหตุ",
  ]);
  h2.font = { name: "Tahoma", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
  h2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };

  for (const mv of params.movements) {
    const prod = prodMap.get(mv.product_id);
    if (
      prod &&
      prod.category !== "medicine" &&
      prod.category !== "vaccine" &&
      prod.category !== "supply"
    ) {
      continue;
    }
    const row = s2.addRow([
      formatThaiDate(mv.created_at),
      prod?.sku ?? "-",
      prod?.name ?? mv.product_id,
      MOVEMENT_TYPE_TH[mv.movement_type] ?? mv.movement_type,
      Number(mv.qty_change ?? 0),
      prod?.base_unit ?? "-",
      mv.note || mv.ref_type || "-",
    ]);
    row.font = { name: "Tahoma", size: 10 };
  }

  s2.columns = [
    { width: 18 },
    { width: 14 },
    { width: 32 },
    { width: 18 },
    { width: 13 },
    { width: 10 },
    { width: 42 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `KhorYor_${params.startDate}_${params.endDate}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
