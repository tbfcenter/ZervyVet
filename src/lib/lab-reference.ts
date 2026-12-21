import type { PetSpecies } from "@/types/database";

export interface LabMetricRange {
  key: string;
  label: string;
  group: "cbc" | "chemistry";
  unit: string;
  description: string;
  min: number;
  max: number;
}

type RangePair = { min: number; max: number };

interface LabMetricBase {
  key: string;
  label: string;
  group: "cbc" | "chemistry";
  unit: string;
  description: string;
  ranges: Record<PetSpecies, RangePair>;
}

const LAB_METRICS_BASE: LabMetricBase[] = [
  {
    key: "WBC",
    label: "WBC",
    group: "cbc",
    unit: "10^3/µL",
    description: "เม็ดเลือดขาว (บ่งชี้การติดเชื้อ/อักเสบ)",
    ranges: {
      dog: { min: 6.0, max: 17.0 },
      cat: { min: 5.5, max: 19.5 },
      exotic: { min: 4.0, max: 14.0 },
      other: { min: 5.5, max: 17.0 },
    },
  },
  {
    key: "HCT",
    label: "HCT (PCV)",
    group: "cbc",
    unit: "%",
    description: "ความเข้มข้นเม็ดเลือดแดงอัดแน่น",
    ranges: {
      dog: { min: 37, max: 55 },
      cat: { min: 30, max: 45 },
      exotic: { min: 30, max: 50 },
      other: { min: 35, max: 55 },
    },
  },
  {
    key: "PLT",
    label: "PLT",
    group: "cbc",
    unit: "10^3/µL",
    description: "เกล็ดเลือด (การแข็งตัวของเลือด)",
    ranges: {
      dog: { min: 175, max: 500 },
      cat: { min: 175, max: 600 },
      exotic: { min: 200, max: 650 },
      other: { min: 175, max: 500 },
    },
  },
  {
    key: "BUN",
    label: "BUN",
    group: "chemistry",
    unit: "mg/dL",
    description: "ค่าการทำงานของไต (Urea Nitrogen)",
    ranges: {
      dog: { min: 7, max: 27 },
      cat: { min: 16, max: 36 },
      exotic: { min: 10, max: 30 },
      other: { min: 7, max: 27 },
    },
  },
  {
    key: "CREA",
    label: "CREA",
    group: "chemistry",
    unit: "mg/dL",
    description: "ค่าไต (Creatinine)",
    ranges: {
      dog: { min: 0.5, max: 1.8 },
      cat: { min: 0.8, max: 2.4 },
      exotic: { min: 0.4, max: 1.8 },
      other: { min: 0.5, max: 1.8 },
    },
  },
  {
    key: "SDMA",
    label: "SDMA",
    group: "chemistry",
    unit: "µg/dL",
    description: "ค่าไตระยะเริ่มต้น (ตรวจจับไว)",
    ranges: {
      dog: { min: 0, max: 14 },
      cat: { min: 0, max: 14 },
      exotic: { min: 0, max: 15 },
      other: { min: 0, max: 14 },
    },
  },
  {
    key: "ALT",
    label: "ALT",
    group: "chemistry",
    unit: "U/L",
    description: "ค่าเอนไซม์ตับ",
    ranges: {
      dog: { min: 10, max: 125 },
      cat: { min: 12, max: 130 },
      exotic: { min: 15, max: 90 },
      other: { min: 10, max: 125 },
    },
  },
  {
    key: "ALP",
    label: "ALP",
    group: "chemistry",
    unit: "U/L",
    description: "ค่าตับ/ท่อน้ำดี",
    ranges: {
      dog: { min: 23, max: 212 },
      cat: { min: 14, max: 111 },
      exotic: { min: 15, max: 140 },
      other: { min: 20, max: 200 },
    },
  },
  {
    key: "TBIL",
    label: "TBIL",
    group: "chemistry",
    unit: "mg/dL",
    description: "ค่าตัวเหลือง/ดีซ่าน (Bilirubin)",
    ranges: {
      dog: { min: 0.0, max: 0.9 },
      cat: { min: 0.0, max: 0.9 },
      exotic: { min: 0.0, max: 1.0 },
      other: { min: 0.0, max: 0.9 },
    },
  },
  {
    key: "GLU",
    label: "GLU",
    group: "chemistry",
    unit: "mg/dL",
    description: "ระดับน้ำตาลในเลือด",
    ranges: {
      dog: { min: 70, max: 143 },
      cat: { min: 74, max: 159 },
      exotic: { min: 75, max: 165 },
      other: { min: 70, max: 150 },
    },
  },
  {
    key: "TP",
    label: "TP",
    group: "chemistry",
    unit: "g/dL",
    description: "โปรตีนรวมในเลือด (Total Protein)",
    ranges: {
      dog: { min: 5.2, max: 8.2 },
      cat: { min: 5.7, max: 8.9 },
      exotic: { min: 5.0, max: 7.8 },
      other: { min: 5.2, max: 8.5 },
    },
  },
  {
    key: "ALB",
    label: "ALB",
    group: "chemistry",
    unit: "g/dL",
    description: "อัลบูมิน (Albumin)",
    ranges: {
      dog: { min: 2.3, max: 4.0 },
      cat: { min: 2.2, max: 4.0 },
      exotic: { min: 2.2, max: 4.2 },
      other: { min: 2.2, max: 4.0 },
    },
  },
];

export const SPECIES_TH_LABEL: Record<PetSpecies, string> = {
  dog: "สุนัข",
  cat: "แมว",
  exotic: "สัตว์พิเศษ",
  other: "สัตว์เลี้ยง",
};

export function getLabMetricsForSpecies(
  species?: PetSpecies | string | null
): LabMetricRange[] {
  const sp: PetSpecies =
    species === "cat" || species === "exotic" || species === "other"
      ? species
      : "dog";
  return LAB_METRICS_BASE.map((m) => ({
    key: m.key,
    label: m.label,
    group: m.group,
    unit: m.unit,
    description: m.description,
    min: m.ranges[sp].min,
    max: m.ranges[sp].max,
  }));
}

export function getMetricRangeForSpecies(
  metricKey: string,
  species?: PetSpecies | string | null
): LabMetricRange | null {
  return (
    getLabMetricsForSpecies(species).find((m) => m.key === metricKey) ?? null
  );
}
