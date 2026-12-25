import { BarChart3, Package, Stethoscope, Users } from "lucide-react";

export type CategoryKey = "finance" | "clinical" | "inventory" | "clients";

export type ReportId =
  | "pnl"
  | "daily_trend"
  | "branch_compare"
  | "rev_category"
  | "payment_recon"
  | "discount_void"
  | "commission"
  | "top_diag"
  | "visit_appt"
  | "vaccine_recall"
  | "dispense_lab"
  | "inv_valuation"
  | "inv_expiring"
  | "inv_movements"
  | "inv_khoryor"
  | "client_ltv"
  | "client_deposit";

export interface ReportDef {
  id: ReportId;
  category: CategoryKey;
  title: string;
  adminOnly?: boolean;
}

export const CATEGORIES: Array<{
  key: CategoryKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "finance", label: "การเงิน", icon: BarChart3 },
  { key: "clinical", label: "คลินิก", icon: Stethoscope },
  { key: "inventory", label: "คลังยา", icon: Package },
  { key: "clients", label: "ลูกค้า", icon: Users },
];

export const REPORT_CATALOG: ReportDef[] = [
  { id: "pnl", category: "finance", title: "กำไร-ขาดทุน", adminOnly: true },
  {
    id: "daily_trend",
    category: "finance",
    title: "แนวโน้มรายวัน & เติบโต",
    adminOnly: true,
  },
  {
    id: "branch_compare",
    category: "finance",
    title: "เปรียบเทียบรายสาขา",
    adminOnly: true,
  },
  { id: "rev_category", category: "finance", title: "แยกหมวดรายได้", adminOnly: true },
  { id: "payment_recon", category: "finance", title: "แยกวิธีชำระเงิน" },
  {
    id: "discount_void",
    category: "finance",
    title: "ส่วนลด / ภาษี / ยกเลิกบิล",
    adminOnly: true,
  },
  { id: "commission", category: "finance", title: "ค่ามือแพทย์-ช่าง" },

  { id: "top_diag", category: "clinical", title: "โรคยอดฮิต Top 10" },
  { id: "visit_appt", category: "clinical", title: "เคส & นัดหมาย" },
  { id: "vaccine_recall", category: "clinical", title: "วัคซีนครบกำหนด" },
  { id: "dispense_lab", category: "clinical", title: "จ่ายยา & ผล Lab" },

  { id: "inv_movements", category: "inventory", title: "เคลื่อนไหวสต็อก / ของติดลบ" },
  { id: "inv_khoryor", category: "inventory", title: "บัญชี ข.ย. (อย./ปศุสัตว์)" },
  {
    id: "inv_valuation",
    category: "inventory",
    title: "มูลค่าสต็อก (ทุน-ขาย)",
    adminOnly: true,
  },
  { id: "inv_expiring", category: "inventory", title: "ใกล้หมดอายุ" },

  { id: "client_ltv", category: "clients", title: "ลูกค้าใช้จ่ายสูงสุด" },
  { id: "client_deposit", category: "clients", title: "สมาชิก & เงินมัดจำ" },
];

export const CATEGORY_LABEL: Record<string, string> = {
  medicine: "ยา",
  vaccine: "วัคซีน",
  supply: "เวชภัณฑ์",
  service: "บริการตรวจ/ผ่าตัด",
  food: "อาหาร",
  grooming: "อาบน้ำ-ตัดขน",
  boarding: "ฝากเลี้ยง",
};

export const PAY_LABEL: Record<string, string> = {
  cash: "เงินสด",
  transfer: "โอน / PromptPay",
  credit_card: "บัตรเครดิต",
  mixed: "ชำระผสม",
};

export const MOVEMENT_LABEL: Record<string, string> = {
  in: "รับเข้า",
  out_visit: "จ่ายออกเคส",
  adjust: "ปรับยอดนับสต็อก",
  return: "คืนสินค้า",
  expired: "ตัดหมดอายุ",
};
