import type { LabType, PetSpecies } from "@/types/database";
import { getMetricRangeForSpecies } from "@/lib/lab-reference";

export type LabPayloadFormat = "hl7" | "astm" | "csv" | "json" | "text";

export interface ParsedLabPayload {
  format: LabPayloadFormat;
  hnCode: string | null;
  visitNo: string | null;
  labType: LabType;
  source: string | null;
  summary: string | null;
  metrics: Record<string, number>;
  unmapped: Array<{ rawCode: string; rawValue: string }>;
}

export interface EvaluatedLabMetric {
  key: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  flag: "low" | "normal" | "high";
}

/**
 * Alias map matching analyzer codes (IDEXX, Mindray, Seamaty, Fujifilm, OCR reports)
 * to Zervy Vet's canonical keys in src/lib/lab-reference.ts.
 */
const METRIC_ALIASES: Record<string, string> = {
  // CBC
  WBC: "WBC",
  "WHITE BLOOD CELL": "WBC",
  "WHITE BLOOD CELLS": "WBC",
  LEUKOCYTE: "WBC",
  LEUKOCYTES: "WBC",
  HCT: "HCT",
  PCV: "HCT",
  HEMATOCRIT: "HCT",
  HAEMATOCRIT: "HCT",
  PLT: "PLT",
  PLATELET: "PLT",
  PLATELETS: "PLT",
  THROMBOCYTE: "PLT",
  // Chemistry
  BUN: "BUN",
  UREA: "BUN",
  "UREA NITROGEN": "BUN",
  "BLOOD UREA NITROGEN": "BUN",
  CREA: "CREA",
  CRE: "CREA",
  CREAT: "CREA",
  CREATININE: "CREA",
  SDMA: "SDMA",
  ALT: "ALT",
  GPT: "ALT",
  SGPT: "ALT",
  ALAT: "ALT",
  ALP: "ALP",
  ALKP: "ALP",
  "ALK PHOS": "ALP",
  "ALKALINE PHOSPHATASE": "ALP",
  TBIL: "TBIL",
  "T-BIL": "TBIL",
  "T BIL": "TBIL",
  "TOTAL BILIRUBIN": "TBIL",
  BILIRUBIN: "TBIL",
  GLU: "GLU",
  GLUC: "GLU",
  GLUCOSE: "GLU",
  BG: "GLU",
  TP: "TP",
  "T-PROT": "TP",
  "TOTAL PROTEIN": "TP",
  ALB: "ALB",
  ALBUMIN: "ALB",
};

const CBC_KEYS = new Set(["WBC", "HCT", "PLT"]);
const CHEM_KEYS = new Set([
  "BUN",
  "CREA",
  "SDMA",
  "ALT",
  "ALP",
  "TBIL",
  "GLU",
  "TP",
  "ALB",
]);

function normalizeCode(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export function resolveMetricKey(rawCode: string): string | null {
  const cleaned = normalizeCode(rawCode);
  if (!cleaned) return null;
  if (METRIC_ALIASES[cleaned]) return METRIC_ALIASES[cleaned];

  // Try stripping common prefixes/suffixes (e.g., "IDEXX^CREA", "CREA-P", "Serum BUN")
  const noPrefix = cleaned.replace(/^(SERUM|PLASMA|BLOOD|WHOLE BLOOD|TEST|LAB)\s+/i, "").trim();
  if (METRIC_ALIASES[noPrefix]) return METRIC_ALIASES[noPrefix];

  const firstToken = cleaned.split(/[\s\-]/)[0];
  if (firstToken && METRIC_ALIASES[firstToken]) return METRIC_ALIASES[firstToken];

  return null;
}

function parseNumericValue(raw: string): number | null {
  const cleaned = raw
    .replace(/,/g, "")
    .replace(/^[<>~=\s]+/, "")
    .replace(/[^\d.\-+eE]/g, " ")
    .trim()
    .split(/\s+/)[0];
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Number(n.toFixed(4)) : null;
}

export function inferLabType(
  metrics: Record<string, number>,
  hint?: string | null
): LabType {
  const h = (hint ?? "").toLowerCase();
  if (h.includes("cbc") || h.includes("hematol") || h.includes("haematol") || h.includes("procyte")) {
    return "cbc";
  }
  if (h.includes("chem") || h.includes("catalyst") || h.includes("biochem")) {
    return "chemistry";
  }
  if (h.includes("xray") || h.includes("x-ray") || h.includes("radiograph") || h.includes("dicom")) {
    return "xray";
  }
  if (h.includes("ultra")) return "ultrasound";
  if (h.includes("urin")) return "urinalysis";
  if (h.includes("parasit")) return "blood_parasite";

  let cbcCount = 0;
  let chemCount = 0;
  for (const k of Object.keys(metrics)) {
    if (CBC_KEYS.has(k)) cbcCount++;
    if (CHEM_KEYS.has(k)) chemCount++;
  }
  if (cbcCount > 0 && chemCount === 0) return "cbc";
  if (chemCount > 0) return "chemistry";
  return "cbc";
}

function extractHnFromText(text: string): string | null {
  const m = text.match(/\b(HN[-_]?\d{3,10})\b/i);
  if (!m) return null;
  return m[1].toUpperCase().replace("_", "-");
}

function extractVisitNoFromText(text: string): string | null {
  const m = text.match(/\b(VN[-_][A-Z0-9\-]+)\b/i);
  return m ? m[1].toUpperCase() : null;
}

/**
 * Parse HL7 v2 ORU^R01 message (pipe/hat delimited: MSH, PID, OBR, OBX).
 */
export function parseHl7LabMessage(raw: string): ParsedLabPayload {
  const lines = raw
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let hnCode: string | null = null;
  let visitNo: string | null = null;
  let source: string | null = null;
  let panelHint: string | null = null;
  const metrics: Record<string, number> = {};
  const unmapped: Array<{ rawCode: string; rawValue: string }> = [];

  for (const line of lines) {
    const segs = line.split("|");
    const segType = segs[0]?.toUpperCase();

    if (segType === "MSH") {
      source = segs[2] || segs[3] || "HL7 Analyzer";
    } else if (segType === "PID") {
      // PID-3 (patient identifier list) or PID-2
      const pid3 = (segs[3] || "").split("^")[0]?.trim();
      const pid2 = (segs[2] || "").split("^")[0]?.trim();
      hnCode = extractHnFromText(pid3 || pid2 || "") || pid3 || pid2 || hnCode;
    } else if (segType === "PV1") {
      // PV1-19 visit number
      const pv19 = (segs[19] || "").split("^")[0]?.trim();
      if (pv19) visitNo = extractVisitNoFromText(pv19) || pv19;
    } else if (segType === "OBR") {
      const obr4 = segs[4] || "";
      if (obr4) panelHint = panelHint || obr4;
      const placer = (segs[2] || "").split("^")[0]?.trim();
      if (placer && !visitNo && placer.toUpperCase().startsWith("VN-")) {
        visitNo = placer.toUpperCase();
      }
    } else if (segType === "OBX") {
      const obsIdRaw = segs[3] || "";
      const obsParts = obsIdRaw.split("^").map((p) => p.trim()).filter(Boolean);
      const valRaw = (segs[5] || "").trim();
      if (!valRaw) continue;

      let matchedKey: string | null = null;
      for (const candidate of obsParts) {
        matchedKey = resolveMetricKey(candidate);
        if (matchedKey) break;
      }

      const num = parseNumericValue(valRaw);
      if (matchedKey && num !== null) {
        metrics[matchedKey] = num;
      } else if (obsParts[0]) {
        unmapped.push({ rawCode: obsParts[0], rawValue: valRaw });
      }
    }
  }

  const labType = inferLabType(metrics, panelHint);
  return {
    format: "hl7",
    hnCode: hnCode || extractHnFromText(raw),
    visitNo: visitNo || extractVisitNoFromText(raw),
    labType,
    source: source || "HL7 v2",
    summary: `นำเข้าอัตโนมัติจาก HL7 (${source || "Analyzer"}) · ${Object.keys(metrics).length} ค่า`,
    metrics,
    unmapped,
  };
}

/**
 * Parse ASTM E1394 / LIS01-A2 frame data (H, P, O, R, L records).
 * Strips optional STX/ETX/frame-number/checksum wrappers.
 */
export function parseAstmLabMessage(raw: string): ParsedLabPayload {
  const cleaned = raw
    .replace(/\x02\d?/g, "\n")
    .replace(/\x03[0-9A-Fa-f]{2}/g, "")
    .replace(/[\x04\x05\x06\x15\x17]/g, "\n");

  const lines = cleaned
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let hnCode: string | null = null;
  let visitNo: string | null = null;
  let source: string | null = null;
  let panelHint: string | null = null;
  const metrics: Record<string, number> = {};
  const unmapped: Array<{ rawCode: string; rawValue: string }> = [];

  for (const line of lines) {
    // Strip optional leading frame digit (e.g. "2P|1|HN-0001")
    const norm = line.replace(/^\d(?=[HPORLQC]\|)/, "");
    const f = norm.split("|");
    const rec = f[0]?.toUpperCase();

    if (rec === "H") {
      source = (f[4] || "").split("^")[0]?.trim() || "ASTM Analyzer";
    } else if (rec === "P") {
      const pId = (f[2] || f[3] || f[4] || "").split("^")[0]?.trim();
      if (pId) hnCode = extractHnFromText(pId) || pId;
    } else if (rec === "O") {
      const specimen = (f[2] || "").split("^")[0]?.trim();
      if (specimen && specimen.toUpperCase().startsWith("VN-")) {
        visitNo = specimen.toUpperCase();
      }
      if (f[4]) panelHint = panelHint || f[4];
    } else if (rec === "R") {
      // ASTM R record: R|seq|^^^CODE|VALUE|UNIT|REF|FLAG|...
      const testParts = (f[2] || "")
        .split("^")
        .map((p) => p.trim())
        .filter(Boolean);
      const valRaw = (f[3] || "").trim();
      if (!valRaw) continue;

      let matchedKey: string | null = null;
      for (const candidate of testParts) {
        matchedKey = resolveMetricKey(candidate);
        if (matchedKey) break;
      }

      const num = parseNumericValue(valRaw);
      if (matchedKey && num !== null) {
        metrics[matchedKey] = num;
      } else if (testParts[0]) {
        unmapped.push({ rawCode: testParts[0], rawValue: valRaw });
      }
    }
  }

  const labType = inferLabType(metrics, panelHint);
  return {
    format: "astm",
    hnCode: hnCode || extractHnFromText(raw),
    visitNo: visitNo || extractVisitNoFromText(raw),
    labType,
    source: source || "ASTM E1394",
    summary: `นำเข้าอัตโนมัติจาก ASTM (${source || "Analyzer"}) · ${Object.keys(metrics).length} ค่า`,
    metrics,
    unmapped,
  };
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cols: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cols.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

/**
 * Parse CSV/TSV/semicolon lab exports (supports headered table or simple CODE,VALUE rows).
 */
export function parseLabCsv(raw: string): ParsedLabPayload {
  const lines = raw
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const metrics: Record<string, number> = {};
  const unmapped: Array<{ rawCode: string; rawValue: string }> = [];
  if (lines.length === 0) {
    return {
      format: "csv",
      hnCode: null,
      visitNo: null,
      labType: "cbc",
      source: "CSV",
      summary: null,
      metrics,
      unmapped,
    };
  }

  const first = lines[0];
  const delimiter = first.includes("\t")
    ? "\t"
    : first.includes(";") && !first.includes(",")
      ? ";"
      : ",";

  const rows = lines.map((l) => splitCsvLine(l, delimiter));
  const header = rows[0].map((h) => h.toLowerCase().trim());

  const testCol = header.findIndex((h) =>
    /(test|code|param|analyte|name|รายการ|ค่าตรวจ)/i.test(h)
  );
  const valCol = header.findIndex((h) =>
    /(value|result|reading|ค่า|ผลตรวจ)/i.test(h)
  );
  const hnCol = header.findIndex((h) => /(^hn|patient.?id|pet.?id)/i.test(h));
  const vnCol = header.findIndex((h) => /(^vn|visit.?no|accession)/i.test(h));

  let hnCode: string | null = null;
  let visitNo: string | null = null;

  if (testCol !== -1 && valCol !== -1) {
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (hnCol !== -1 && r[hnCol] && !hnCode) {
        hnCode = extractHnFromText(r[hnCol]) || r[hnCol].trim();
      }
      if (vnCol !== -1 && r[vnCol] && !visitNo) {
        visitNo = extractVisitNoFromText(r[vnCol]) || r[vnCol].trim();
      }
      const rawCode = r[testCol] ?? "";
      const rawValue = r[valCol] ?? "";
      if (!rawCode || !rawValue) continue;
      const key = resolveMetricKey(rawCode);
      const num = parseNumericValue(rawValue);
      if (key && num !== null) {
        metrics[key] = num;
      } else {
        unmapped.push({ rawCode, rawValue });
      }
    }
  } else {
    // Fallback: wide header (e.g. HN,WBC,HCT,BUN,CREA) or simple 2-col CODE,VALUE
    const hasWideMetrics = header.some((h) => resolveMetricKey(h) !== null);
    if (hasWideMetrics && rows.length >= 2) {
      const r = rows[1];
      for (let c = 0; c < rows[0].length; c++) {
        if (c === hnCol && r[c]) hnCode = extractHnFromText(r[c]) || r[c];
        if (c === vnCol && r[c]) visitNo = extractVisitNoFromText(r[c]) || r[c];
        const key = resolveMetricKey(rows[0][c] ?? "");
        const num = parseNumericValue(r[c] ?? "");
        if (key && num !== null) metrics[key] = num;
      }
    } else {
      for (const r of rows) {
        if (r.length < 2) continue;
        const key = resolveMetricKey(r[0]);
        const num = parseNumericValue(r[1]);
        if (key && num !== null) {
          metrics[key] = num;
        } else if (r[0] && r[1] && !/^(test|code|param)/i.test(r[0])) {
          unmapped.push({ rawCode: r[0], rawValue: r[1] });
        }
      }
    }
  }

  return {
    format: "csv",
    hnCode: hnCode || extractHnFromText(raw),
    visitNo: visitNo || extractVisitNoFromText(raw),
    labType: inferLabType(metrics, raw),
    source: "CSV Import",
    summary: `นำเข้าจากไฟล์ CSV · ${Object.keys(metrics).length} ค่า`,
    metrics,
    unmapped,
  };
}

/**
 * Parse OCR / PDF extracted text or pasted lab slip text into canonical metrics.
 */
export function parseLabTextOrOcr(raw: string): ParsedLabPayload {
  const metrics: Record<string, number> = {};
  const lines = raw.split(/\r\n|\r|\n/);

  const aliasKeys = Object.keys(METRIC_ALIASES).sort((a, b) => b.length - a.length);
  const escaped = aliasKeys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"));
  const linePattern = new RegExp(
    `(?:^|[^A-Za-z0-9])(${escaped.join("|")})(?:\\s*\\([^)]{0,16}\\))?[\\s:=\\-|]{1,12}([<>~]?\\d+(?:[.,]\\d+)?)`,
    "gi"
  );

  for (const line of lines) {
    let m: RegExpExecArray | null;
    linePattern.lastIndex = 0;
    while ((m = linePattern.exec(line)) !== null) {
      const key = resolveMetricKey(m[1]);
      const num = parseNumericValue(m[2]);
      if (key && num !== null && metrics[key] === undefined) {
        metrics[key] = num;
      }
    }
  }

  return {
    format: "text",
    hnCode: extractHnFromText(raw),
    visitNo: extractVisitNoFromText(raw),
    labType: inferLabType(metrics, raw),
    source: "PDF/OCR",
    summary: `สกัดค่าจากเอกสาร PDF/OCR · ${Object.keys(metrics).length} ค่า`,
    metrics,
    unmapped: [],
  };
}

/**
 * Parse normalized JSON webhook payload from a Local Bridge or lab partner.
 */
export function parseJsonLabPayload(input: unknown): ParsedLabPayload {
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rawResults =
    (obj.metrics && typeof obj.metrics === "object"
      ? obj.metrics
      : obj.results && typeof obj.results === "object"
        ? obj.results
        : obj.results_json && typeof obj.results_json === "object"
          ? obj.results_json
          : {}) as Record<string, unknown> | Array<Record<string, unknown>>;

  const metrics: Record<string, number> = {};
  const unmapped: Array<{ rawCode: string; rawValue: string }> = [];

  if (Array.isArray(rawResults)) {
    for (const item of rawResults) {
      const code = String(item.code ?? item.test ?? item.name ?? item.key ?? "");
      const val = String(item.value ?? item.result ?? "");
      const key = resolveMetricKey(code);
      const num = parseNumericValue(val);
      if (key && num !== null) metrics[key] = num;
      else if (code) unmapped.push({ rawCode: code, rawValue: val });
    }
  } else {
    for (const [rawCode, rawVal] of Object.entries(rawResults)) {
      const key = resolveMetricKey(rawCode);
      const num = parseNumericValue(String(rawVal ?? ""));
      if (key && num !== null) metrics[key] = num;
      else unmapped.push({ rawCode, rawValue: String(rawVal ?? "") });
    }
  }

  const hnCode =
    typeof obj.hn_code === "string"
      ? obj.hn_code.trim()
      : typeof obj.hn === "string"
        ? obj.hn.trim()
        : typeof obj.patient_id === "string"
          ? obj.patient_id.trim()
          : null;
  const visitNo =
    typeof obj.visit_no === "string"
      ? obj.visit_no.trim()
      : typeof obj.vn === "string"
        ? obj.vn.trim()
        : null;
  const source = typeof obj.source === "string" ? obj.source.trim() : "JSON Webhook";
  const summary =
    typeof obj.summary === "string" && obj.summary.trim()
      ? obj.summary.trim()
      : `นำเข้าผ่าน Webhook (${source}) · ${Object.keys(metrics).length} ค่า`;

  return {
    format: "json",
    hnCode,
    visitNo,
    labType: inferLabType(
      metrics,
      typeof obj.lab_type === "string" ? obj.lab_type : null
    ),
    source,
    summary,
    metrics,
    unmapped,
  };
}

/**
 * Auto-detect payload format (JSON, HL7 v2, ASTM E1394, CSV, or OCR/PDF text) and parse.
 */
export function detectAndParseLabPayload(raw: string): ParsedLabPayload {
  const trimmed = raw.trim();
  if (!trimmed) {
    return parseLabTextOrOcr("");
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parseJsonLabPayload(parsed);
      }
    } catch {
      // fall through to text parsers
    }
  }

  if (/^MSH\|/m.test(trimmed) || /^OBX\|/m.test(trimmed)) {
    return parseHl7LabMessage(trimmed);
  }

  if (
    /\x02/.test(trimmed) ||
    /^(?:\d)?H\|\\?\^/m.test(trimmed) ||
    (/^(?:\d)?R\|\d+\|/m.test(trimmed) && /^(?:\d)?[POL]\|/m.test(trimmed))
  ) {
    return parseAstmLabMessage(trimmed);
  }

  const lines = trimmed.split(/\r\n|\r|\n/).filter(Boolean);
  const commaRows = lines.filter((l) => l.includes(",") || l.includes("\t")).length;
  if (lines.length >= 2 && commaRows / lines.length >= 0.7) {
    return parseLabCsv(trimmed);
  }

  return parseLabTextOrOcr(trimmed);
}

/**
 * Evaluate parsed metric values against species-specific reference ranges.
 */
export function evaluateLabMetrics(
  metrics: Record<string, number>,
  species?: PetSpecies | string | null
): EvaluatedLabMetric[] {
  const out: EvaluatedLabMetric[] = [];
  for (const [key, value] of Object.entries(metrics)) {
    const range = getMetricRangeForSpecies(key, species);
    if (!range) continue;
    const flag: "low" | "normal" | "high" =
      value < range.min ? "low" : value > range.max ? "high" : "normal";
    out.push({
      key,
      value,
      unit: range.unit,
      min: range.min,
      max: range.max,
      flag,
    });
  }
  return out;
}

/**
 * Lightweight browser-side PDF text extractor (reads uncompressed & basic FlateDecode-free PDF strings).
 * Used before falling back to OCR for scanned image PDFs.
 */
export function extractTextFromPdfBytes(bytes: Uint8Array): string {
  const decoder = new TextDecoder("latin1");
  const raw = decoder.decode(bytes);
  const chunks: string[] = [];

  // Extract parenthesized literal strings inside PDF text objects BT ... ET
  const btBlocks = raw.match(/BT[\s\S]*?ET/g) ?? [];
  for (const block of btBlocks) {
    const literals = block.match(/\((?:\\.|[^\\()])*\)/g) ?? [];
    for (const lit of literals) {
      const inner = lit
        .slice(1, -1)
        .replace(/\\n/g, "\n")
        .replace(/\\r/g, "\n")
        .replace(/\\t/g, " ")
        .replace(/\\\(/g, "(")
        .replace(/\\\)/g, ")")
        .replace(/\\\\/g, "\\");
      if (inner.trim()) chunks.push(inner);
    }
  }
  return chunks.join(" ").replace(/\s+/g, " ").trim();
}
