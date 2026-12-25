import type { PetSpecies } from "@/types/database";

export type DrugAlertSeverity = "critical" | "warning";

export interface DrugSafetyAlert {
  id: string;
  severity: DrugAlertSeverity;
  title: string;
  detail: string;
  matchedItems: string[];
}

interface DrugClassDef {
  key: string;
  label: string;
  pattern: RegExp;
}

const DRUG_CLASSES: DrugClassDef[] = [
  {
    key: "nsaid",
    label: "NSAID (กลุ่มลดอักเสบที่ไม่ใช่สเตียรอยด์)",
    pattern:
      /(meloxicam|metacam|carprofen|rimadyl|firocoxib|previcox|robenacoxib|onsior|tolfenamic|tolfedine|ketoprofen|ibuprofen|naproxen|aspirin|diclofenac|flunixin)/i,
  },
  {
    key: "steroid",
    label: "Corticosteroid (สเตียรอยด์)",
    pattern:
      /(prednisolone|prednisone|dexamethasone|methylprednisolone|hydrocortisone|triamcinolone|betamethasone)/i,
  },
  {
    key: "fluoroquinolone",
    label: "Fluoroquinolone",
    pattern: /(enrofloxacin|baytril|marbofloxacin|pradofloxacin|ciprofloxacin)/i,
  },
  {
    key: "aminoglycoside",
    label: "Aminoglycoside",
    pattern: /(gentamicin|amikacin|neomycin|kanamycin|streptomycin)/i,
  },
  {
    key: "loop_diuretic",
    label: "Loop Diuretic",
    pattern: /(furosemide|lasix|torsemide)/i,
  },
  {
    key: "beta_lactam",
    label: "Penicillin / Beta-lactam",
    pattern: /(amoxicillin|amoxy|clavamox|synulox|ampicillin|penicillin|cephalexin|cefovecin|convenia|ceftriaxone)/i,
  },
  {
    key: "doxycycline",
    label: "Tetracycline / Doxycycline",
    pattern: /(doxycycline|tetracycline|oxytetracycline|minocycline)/i,
  },
  {
    key: "macrolide",
    label: "Macrolide / Lincosamide",
    pattern: /(azithromycin|clindamycin|erythromycin|tylosin)/i,
  },
  {
    key: "warfarin_anticoag",
    label: "ยาต้านการแข็งตัวของเลือด",
    pattern: /(warfarin|heparin|clopidogrel|rivaroxaban)/i,
  },
  {
    key: "ivermectin",
    label: "Macrocyclic Lactone (Ivermectin)",
    pattern: /(ivermectin|moxidectin|doramectin)/i,
  },
];

const MDR1_BREEDS = /(collie|sheltie|shetland|australian shepherd|aussie|border collie|old english sheepdog|whippet)/i;

/**
 * Rule-based veterinary drug safety checker.
 * Checks species contraindications, breed MDR1 risk, duplicate drug classes,
 * and common high-risk drug-drug interactions before dispensing.
 */
export function evaluateDrugSafety(params: {
  itemNames: string[];
  species?: PetSpecies | string | null;
  breed?: string | null;
  weightKg?: number | null;
  allergies?: string | null;
}): DrugSafetyAlert[] {
  const alerts: DrugSafetyAlert[] = [];
  const names = params.itemNames.map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) return alerts;

  const isCat = params.species === "cat";
  const isRabbitOrRodent =
    params.species === "exotic" &&
    /(rabbit|กระต่าย|guinea|แกสบี้|hamster|แฮมสเตอร์|chinchilla)/i.test(
      params.breed ?? ""
    );
  const breedText = params.breed ?? "";

  // 1) Species & breed absolute contraindications
  for (const name of names) {
    if (isCat && /(acetaminophen|paracetamol|tylenol|พาราเซตามอล|พารา)/i.test(name)) {
      alerts.push({
        id: `cat-paracetamol-${name}`,
        severity: "critical",
        title: "ห้ามใช้เด็ดขาดในแมว: Paracetamol / Acetaminophen",
        detail: "ทำให้เกิดภาวะ Methemoglobinemia และตับวายเฉียบพลันถึงชีวิตในแมว",
        matchedItems: [name],
      });
    }
    if (isCat && /(permethrin|pyrethrin|pyrethroid|เพอร์เมทริน)/i.test(name)) {
      alerts.push({
        id: `cat-permethrin-${name}`,
        severity: "critical",
        title: "ห้ามใช้ในแมว: Permethrin / Pyrethroid",
        detail: "เสี่ยงอาการชักและพิษต่อระบบประสาทเฉียบพลันในแมว",
        matchedItems: [name],
      });
    }
    if (/(ibuprofen|naproxen|ไอบูโพรเฟน)/i.test(name)) {
      alerts.push({
        id: `tox-human-nsaid-${name}`,
        severity: "critical",
        title: "อันตรายสูงในสัตว์เลี้ยง: Human NSAID (Ibuprofen/Naproxen)",
        detail: "เสี่ยงแผลในกระเพาะอาหาร เลือดออกทางเดินอาหาร และไตวายเฉียบพลัน",
        matchedItems: [name],
      });
    }
    if (isCat && /(enrofloxacin|baytril)/i.test(name)) {
      alerts.push({
        id: `cat-enro-${name}`,
        severity: "warning",
        title: "ระวังขนาดยาในแมว: Enrofloxacin",
        detail: "ห้ามเกิน 5 mg/kg/วัน เพราะเสี่ยงจอประสาทตาเสื่อมถาวร (blindness)",
        matchedItems: [name],
      });
    }
    if (isCat && /(doxycycline)/i.test(name)) {
      alerts.push({
        id: `cat-doxy-${name}`,
        severity: "warning",
        title: "ข้อควรระวังในแมว: Doxycycline",
        detail: "ควรป้อนน้ำตาม 5-10 mL หรือให้อาหารตามเพื่อลดความเสี่ยงหลอดอาหารตีบ",
        matchedItems: [name],
      });
    }
    if (isRabbitOrRodent && /(amoxicillin|ampicillin|penicillin|clindamycin|lincomycin)/i.test(name)) {
      alerts.push({
        id: `exotic-abx-${name}`,
        severity: "critical",
        title: "ห้ามใช้แบบกินในกระต่าย/สัตว์ฟันแทะ",
        detail: "เสี่ยงทำลายแบคทีเรียในทางเดินอาหาร (Dysbiosis / Enterotoxemia)",
        matchedItems: [name],
      });
    }
    if (MDR1_BREEDS.test(breedText) && /(ivermectin|moxidectin|loperamide)/i.test(name)) {
      alerts.push({
        id: `mdr1-${name}`,
        severity: "critical",
        title: "เสี่ยงพันธุกรรม MDR1 ในสายพันธุ์นี้",
        detail: `สายพันธุ์ "${breedText}" มีความเสี่ยงพิษต่อระบบประสาทจาก ${name} หากยังไม่ตรวจ MDR1`,
        matchedItems: [name],
      });
    }
  }

  // 2) Classify items for drug-drug interactions & duplicate class detection
  const classMatches = new Map<string, string[]>();
  for (const name of names) {
    for (const cls of DRUG_CLASSES) {
      if (cls.pattern.test(name)) {
        const list = classMatches.get(cls.key) ?? [];
        if (!list.includes(name)) list.push(name);
        classMatches.set(cls.key, list);
      }
    }
  }

  const nsaids = classMatches.get("nsaid") ?? [];
  const steroids = classMatches.get("steroid") ?? [];
  const aminos = classMatches.get("aminoglycoside") ?? [];
  const loops = classMatches.get("loop_diuretic") ?? [];
  const warfarins = classMatches.get("warfarin_anticoag") ?? [];

  if (nsaids.length >= 2) {
    alerts.push({
      id: "ddi-double-nsaid",
      severity: "critical",
      title: "ยาซ้ำกลุ่ม: NSAID + NSAID",
      detail: "ห้ามใช้ NSAID มากกว่า 1 ตัวพร้อมกัน เสี่ยงแผลกระเพาะอาหารทะลุและไตวาย",
      matchedItems: nsaids,
    });
  }

  if (nsaids.length > 0 && steroids.length > 0) {
    alerts.push({
      id: "ddi-nsaid-steroid",
      severity: "critical",
      title: "ยาตีกัน: NSAID + Corticosteroid",
      detail: "เพิ่มความเสี่ยงเลือดออกทางเดินอาหารและกระเพาะอาหารทะลุอย่างมาก",
      matchedItems: [...nsaids, ...steroids],
    });
  }

  if (aminos.length > 0 && loops.length > 0) {
    alerts.push({
      id: "ddi-amino-loop",
      severity: "warning",
      title: "ยาตีกัน: Aminoglycoside + Loop Diuretic",
      detail: "เพิ่มความเสี่ยงพิษต่อไตและหู (Nephrotoxicity / Ototoxicity) ควรตรวจค่าไต",
      matchedItems: [...aminos, ...loops],
    });
  }

  if (nsaids.length > 0 && warfarins.length > 0) {
    alerts.push({
      id: "ddi-nsaid-anticoag",
      severity: "warning",
      title: "ยาตีกัน: NSAID + ยาต้านการแข็งตัวของเลือด",
      detail: "เพิ่มความเสี่ยงภาวะเลือดออกผิดปกติ",
      matchedItems: [...nsaids, ...warfarins],
    });
  }

  // 3) Check allergy token overlap across all items (batch reminder)
  if (params.allergies?.trim()) {
    const tokens = params.allergies
      .toLowerCase()
      .split(/[\s,;/]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);
    for (const name of names) {
      const lower = name.toLowerCase();
      const matched = tokens.find((tok) => lower.includes(tok));
      if (matched) {
        alerts.push({
          id: `allergy-${name}`,
          severity: "critical",
          title: `ตรงกับประวัติแพ้ยาของสัตว์ (${matched})`,
          detail: `กรุณาทบทวนรายการ ${name} ก่อนจ่ายยาจริง`,
          matchedItems: [name],
        });
      }
    }
  }

  // Sort critical alerts first
  return alerts.sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1
  );
}
