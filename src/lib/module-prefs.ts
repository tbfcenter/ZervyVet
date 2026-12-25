export const OPTIONAL_MODULES: Array<{ href: string; label: string; desc: string }> = [
  { href: "/ipd", label: "สัตว์ป่วยใน (IPD)", desc: "ห้องพักรักษาและตารางให้น้ำเกลือ" },
  { href: "/lab", label: "แล็บและเอกซเรย์", desc: "บันทึกผลตรวจเลือดและแนบภาพ" },
  { href: "/grooming", label: "อาบน้ำ-ตัดขน", desc: "บอร์ดติดตามคิวช่างอาบน้ำ" },
  { href: "/boarding", label: "ฝากเลี้ยง", desc: "จัดการกรงและห้องพักฝากเลี้ยง" },
  { href: "/accounting", label: "บัญชีและภาษี", desc: "ใบกำกับ A4, ภ.พ.30, 50 ทวิ" },
];

export const COMPACT_HIDDEN_MODULES: string[] = [
  "/ipd",
  "/grooming",
  "/boarding",
];

export const FULL_HIDDEN_MODULES: string[] = [];

const HIDDEN_MODULES_KEY = "zervy_vet_hidden_modules_v1";

export function normalizeHiddenModules(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input.filter((x): x is string => typeof x === "string");
}

export function getHiddenModules(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HIDDEN_MODULES_KEY);
    if (!raw) return [];
    return normalizeHiddenModules(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function setHiddenModules(hidden: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HIDDEN_MODULES_KEY, JSON.stringify(hidden));
    window.dispatchEvent(new CustomEvent("zervy-modules-changed"));
  } catch {
    // ignore
  }
}
