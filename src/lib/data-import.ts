import type {
  DrugControlClass,
  MemberTier,
  PetGender,
  PetSpecies,
  ProductCategory,
} from "@/types/database";

export type ImportKind = "owners_pets" | "products";

export interface ParsedOwnerPetRow {
  rowNo: number;
  ownerName: string;
  phone: string;
  lineId: string;
  taxId: string;
  address: string;
  memberTier: MemberTier;
  petName: string;
  species: PetSpecies;
  breed: string;
  gender: PetGender;
  weightKg: number | null;
  allergies: string;
  dob: string;
  error?: string;
}

export interface ParsedProductRow {
  rowNo: number;
  sku: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  baseUnit: string;
  packUnit: string;
  conversionRate: number;
  costPrice: number;
  sellPrice: number;
  stockQty: number;
  reorderPoint: number;
  isTrackStock: boolean;
  defaultUsageInstruction: string;
  drugControlClass: DrugControlClass;
  fdaRegNo: string;
  error?: string;
}

function normalizeHeader(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_\-()/.]+/g, "");
}

function getField(row: Record<string, unknown>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const target = normalizeHeader(alias);
    const hit = entries.find(([k]) => normalizeHeader(k) === target);
    if (hit && hit[1] !== undefined && hit[1] !== null) {
      return String(hit[1]).trim();
    }
  }
  return "";
}

export function normalizeSpecies(raw: string): PetSpecies {
  const s = raw.trim().toLowerCase();
  if (!s) return "dog";
  if (/(cat|แมว|feline|เหมียว)/.test(s)) return "cat";
  if (/(dog|สุนัข|หมา|canine)/.test(s)) return "dog";
  if (/(exotic|rabbit|กระต่าย|hamster|นก|bird|reptile|เต่า|ปลา|สัตว์พิเศษ|แกสบี้)/.test(s)) {
    return "exotic";
  }
  return "other";
}

export function normalizeGender(raw: string): PetGender {
  const s = raw.trim().toLowerCase();
  if (/^(m|male|ผู้|ตัวผู้|ชาย)/.test(s)) return "male";
  if (/^(f|female|เมีย|ตัวเมีย|หญิง)/.test(s)) return "female";
  return "unknown";
}

export function normalizeMemberTier(raw: string): MemberTier {
  const s = raw.trim().toLowerCase();
  if (s.includes("vip")) return "vip";
  if (s.includes("silver") || s.includes("เงิน")) return "silver";
  return "standard";
}

export function normalizeProductCategory(raw: string): ProductCategory {
  const s = raw.trim().toLowerCase();
  if (/(vac|วัคซีน)/.test(s)) return "vaccine";
  if (/(sup|เวชภัณฑ์|syringe|เข็ม|ผ้าก๊อซ)/.test(s)) return "supply";
  if (/(serv|บริการ|ตรวจ|ผ่าตัด|fee)/.test(s)) return "service";
  if (/(food|อาหาร|snack|ขนม)/.test(s)) return "food";
  if (/(groom|อาบน้ำ|ตัดขน)/.test(s)) return "grooming";
  if (/(board|ฝากเลี้ยง|โรงแรม|hotel)/.test(s)) return "boarding";
  return "medicine";
}

export function normalizeDrugControlClass(raw: string): DrugControlClass {
  const s = raw.trim().toLowerCase();
  if (/(special|ควบคุมพิเศษ|พิเศษ)/.test(s)) return "special_control";
  if (/(danger|อันตราย|ข\.?ย\.?\s*10|rx)/.test(s)) return "dangerous";
  return "general";
}

export function parseCsvText(text: string): Array<Record<string, string>> {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let current: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      current.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      current.push(field);
      field = "";
      if (current.some((c) => c.trim().length > 0)) rows.push(current);
      current = [];
    } else {
      field += ch;
    }
  }
  current.push(field);
  if (current.some((c) => c.trim().length > 0)) rows.push(current);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cells) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = (cells[idx] ?? "").trim();
    });
    return obj;
  });
}

export function mapOwnerPetRows(
  rawRows: Array<Record<string, unknown>>
): ParsedOwnerPetRow[] {
  return rawRows.map((row, idx) => {
    const ownerName = getField(row, [
      "owner_name",
      "owner",
      "full_name",
      "ชื่อเจ้าของ",
      "เจ้าของ",
      "ชื่อลูกค้า",
      "ลูกค้า",
    ]);
    const phone = getField(row, [
      "phone",
      "tel",
      "mobile",
      "เบอร์โทร",
      "เบอร์โทรศัพท์",
      "โทรศัพท์",
      "โทร",
    ]);
    const lineId = getField(row, ["line_id", "line", "ไลน์"]);
    const taxId = getField(row, ["tax_id", "เลขผู้เสียภาษี", "เลขประจำตัวผู้เสียภาษี"]);
    const address = getField(row, ["address", "ที่อยู่"]);
    const memberTier = normalizeMemberTier(
      getField(row, ["member_tier", "tier", "ระดับสมาชิก"])
    );
    const petName = getField(row, [
      "pet_name",
      "pet",
      "ชื่อสัตว์เลี้ยง",
      "ชื่อสัตว์",
      "สัตว์เลี้ยง",
    ]);
    const species = normalizeSpecies(getField(row, ["species", "ชนิดสัตว์", "ชนิด"]));
    const breed = getField(row, ["breed", "สายพันธุ์", "พันธุ์"]);
    const gender = normalizeGender(getField(row, ["gender", "sex", "เพศ"]));
    const weightRaw = getField(row, ["weight_kg", "weight", "น้ำหนัก", "น้ำหนักกก"]);
    const weightParsed = weightRaw ? Number(weightRaw.replace(/[^\d.]/g, "")) : NaN;
    const weightKg = Number.isFinite(weightParsed) && weightParsed > 0 ? weightParsed : null;
    const allergies = getField(row, ["allergies", "allergy", "ประวัติแพ้ยา", "แพ้ยา"]);
    const dob = getField(row, ["dob", "birth_date", "วันเกิด"]);

    let error: string | undefined;
    if (!ownerName) error = "ไม่พบชื่อเจ้าของ";
    else if (!phone) error = "ไม่พบเบอร์โทรศัพท์";

    return {
      rowNo: idx + 2,
      ownerName,
      phone,
      lineId,
      taxId,
      address,
      memberTier,
      petName,
      species,
      breed,
      gender,
      weightKg,
      allergies,
      dob: /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : "",
      error,
    };
  });
}

export function mapProductRows(
  rawRows: Array<Record<string, unknown>>
): ParsedProductRow[] {
  return rawRows.map((row, idx) => {
    const rawSku = getField(row, ["sku", "code", "รหัสสินค้า", "รหัสยา", "รหัส"]);
    const barcode = getField(row, ["barcode", "บาร์โค้ด"]);
    const name = getField(row, ["name", "product_name", "ชื่อรายการ", "ชื่อยา", "ชื่อสินค้า"]);
    const category = normalizeProductCategory(
      getField(row, ["category", "type", "หมวดหมู่", "ประเภท"])
    );
    const baseUnit = getField(row, ["base_unit", "unit", "หน่วยย่อย", "หน่วย"]) || "ชิ้น";
    const packUnit = getField(row, ["pack_unit", "หน่วยแพ็ค", "หน่วยใหญ่"]);
    const convRaw = Number(
      getField(row, ["conversion_rate", "rate", "อัตราแปลง"]) || "1"
    );
    const conversionRate = Number.isFinite(convRaw) && convRaw >= 1 ? convRaw : 1;
    const costRaw = Number(getField(row, ["cost_price", "cost", "ราคาทุน", "ต้นทุน"]) || "0");
    const sellRaw = Number(
      getField(row, ["sell_price", "price", "ราคาขาย", "ราคา"]) || "0"
    );
    const stockRaw = Number(
      getField(row, ["stock_qty", "stock", "qty", "คงเหลือ", "สต็อก"]) || "0"
    );
    const reorderRaw = Number(
      getField(row, ["reorder_point", "min_stock", "จุดสั่งซื้อซ้ำ", "ขั้นต่ำ"]) || "10"
    );
    const usage = getField(row, [
      "default_usage_instruction",
      "usage",
      "วิธีใช้",
      "ฉลากยา",
    ]);
    const drugControlClass = normalizeDrugControlClass(
      getField(row, ["drug_control_class", "control_class", "ระดับยา", "ประเภทยาอย"])
    );
    const fdaRegNo = getField(row, [
      "fda_reg_no",
      "reg_no",
      "เลขทะเบียนยา",
      "เลขทะเบียนตำรับยา",
    ]);
    const nonStockCat =
      category === "service" || category === "grooming" || category === "boarding";

    let error: string | undefined;
    if (!name) error = "ไม่พบชื่อรายการ";
    else if (!Number.isFinite(sellRaw) || sellRaw < 0) error = "ราคาขายไม่ถูกต้อง";

    return {
      rowNo: idx + 2,
      sku: rawSku || `IMP-${String(idx + 1).padStart(4, "0")}`,
      barcode,
      name,
      category,
      baseUnit,
      packUnit,
      conversionRate,
      costPrice: Number.isFinite(costRaw) && costRaw >= 0 ? costRaw : 0,
      sellPrice: Number.isFinite(sellRaw) && sellRaw >= 0 ? sellRaw : 0,
      stockQty: Number.isFinite(stockRaw) && stockRaw >= 0 ? stockRaw : 0,
      reorderPoint: Number.isFinite(reorderRaw) && reorderRaw >= 0 ? reorderRaw : 10,
      isTrackStock: !nonStockCat,
      defaultUsageInstruction: usage,
      drugControlClass,
      fdaRegNo,
      error,
    };
  });
}

export function buildImportTemplateCsv(kind: ImportKind): string {
  if (kind === "owners_pets") {
    return [
      "owner_name,phone,line_id,tax_id,address,member_tier,pet_name,species,breed,gender,weight_kg,allergies,dob",
      'คุณสมชาย ใจดี,081-234-5678,@somchai,1100700123456,"12/4 ถ.สุขุมวิท กรุงเทพฯ",vip,มะลิ,cat,Scottish Fold,female,4.2,แพ้ Penicillin,2023-05-10',
      'คุณสมหญิง รักสัตว์,089-999-8888,,,บางนา กรุงเทพฯ,standard,บัดดี้,dog,Golden Retriever,male,26.5,,2021-11-02',
    ].join("\r\n");
  }
  return [
    "sku,barcode,name,category,base_unit,pack_unit,conversion_rate,cost_price,sell_price,stock_qty,reorder_point,drug_control_class,fda_reg_no,default_usage_instruction",
    'MED-101,8851234567890,Amoxy-Clav 250mg,medicine,เม็ด,แผง,10,6.5,15,120,20,dangerous,1D 102/66,"ป้อนครั้งละ 1 เม็ด วันละ 2 ครั้ง หลังอาหาร"',
    'VAC-101,,Rabies Vaccine,vaccine,เข็ม,กล่อง,10,85,350,30,10,special_control,1F 045/65,"ฉีดใต้ผิวหนังปีละ 1 ครั้ง"',
  ].join("\r\n");
}
