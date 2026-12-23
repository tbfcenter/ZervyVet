"use client";

import { useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  ScanText,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  detectAndParseLabPayload,
  evaluateLabMetrics,
  extractTextFromPdfBytes,
  parseLabTextOrOcr,
  type ParsedLabPayload,
} from "@/lib/lab-parsers";
import type { LabType, PetSpecies } from "@/types/database";
import { Button } from "@/components/ui/button";

interface LabImportPanelProps {
  species: PetSpecies;
  onApply: (data: {
    labType: LabType;
    metrics: Record<string, string>;
    summary: string;
    sourceFile: File | null;
  }) => void;
}

const FORMAT_LABEL: Record<string, string> = {
  hl7: "HL7 v2 (ORU^R01)",
  astm: "ASTM E1394 / LIS01",
  csv: "CSV / ตารางเครื่องแล็บ",
  json: "JSON Bridge",
  text: "PDF / OCR ข้อความ",
};

export function LabImportPanel({ species, onApply }: LabImportPanelProps) {
  const [rawText, setRawText] = useState("");
  const [parsed, setParsed] = useState<ParsedLabPayload | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);

  async function handleFileSelect(f: File | null) {
    if (!f) return;
    setSourceFile(f);
    const name = f.name.toLowerCase();

    try {
      // 1. Plain structured files (CSV / TSV / HL7 / ASTM / JSON / TXT)
      if (
        name.endsWith(".csv") ||
        name.endsWith(".tsv") ||
        name.endsWith(".txt") ||
        name.endsWith(".hl7") ||
        name.endsWith(".astm") ||
        name.endsWith(".json")
      ) {
        const text = await f.text();
        setRawText(text);
        const result = detectAndParseLabPayload(text);
        setParsed(result);
        const count = Object.keys(result.metrics).length;
        if (count > 0) {
          toast.success(`อ่านค่าสำเร็จ ${count} รายการ (${FORMAT_LABEL[result.format] ?? result.format})`);
        } else {
          toast.info("ไม่พบค่าที่ตรงเกณฑ์ ลองตรวจสอบรูปแบบคอลัมน์ในช่องข้อความด้านล่าง");
        }
        return;
      }

      // 2. PDF file -> extract embedded text first
      if (name.endsWith(".pdf")) {
        const buf = new Uint8Array(await f.arrayBuffer());
        const extracted = extractTextFromPdfBytes(buf);
        setRawText(extracted);
        if (extracted.length > 0) {
          const result = parseLabTextOrOcr(extracted);
          setParsed(result);
          const count = Object.keys(result.metrics).length;
          if (count > 0) {
            toast.success(`สกัดค่าจาก PDF สำเร็จ ${count} รายการ`);
            return;
          }
        }
        toast.info("PDF นี้เป็นไฟล์สแกนภาพ (ไม่มีข้อความฝัง) แนบเป็นเอกสารและอัปโหลดรูปเพื่ออ่าน OCR หรือวางข้อความได้ครับ");
        return;
      }

      // 3. Image slip (JPG / PNG / WebP) -> lazy-load Tesseract OCR in browser
      if (f.type.startsWith("image/")) {
        setOcrLoading(true);
        setOcrProgress(5);
        const { createWorker } = await import("tesseract.js");
        const worker = await createWorker("eng", 1, {
          logger: (m: { status?: string; progress?: number }) => {
            if (typeof m.progress === "number") {
              setOcrProgress(Math.round(m.progress * 100));
            }
          },
        });
        const res = await worker.recognize(f);
        await worker.terminate();

        const ocrText = res.data.text ?? "";
        setRawText(ocrText);
        const result = parseLabTextOrOcr(ocrText);
        setParsed(result);
        const count = Object.keys(result.metrics).length;
        if (count > 0) {
          toast.success(`อ่าน OCR จากรูปสำเร็จ ${count} รายการ (โปรดตรวจทานก่อนบันทึก)`);
        } else {
          toast.info("OCR อ่านข้อความแล้ว แต่ยังจับคู่ชื่อค่าเลือดไม่ได้ ลองแก้ข้อความแล้วกดวิเคราะห์อีกครั้ง");
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อ่านไฟล์ผลแล็บไม่สำเร็จ");
    } finally {
      setOcrLoading(false);
    }
  }

  function handleAnalyzeText() {
    if (!rawText.trim()) return;
    const result = detectAndParseLabPayload(rawText);
    setParsed(result);
    const count = Object.keys(result.metrics).length;
    if (count > 0) {
      toast.success(`วิเคราะห์พบค่าเลือด ${count} รายการ`);
    } else {
      toast.info("ยังไม่พบค่าที่ตรงกับระบบ (เช่น WBC, HCT, PLT, BUN, CREA, ALT, ALP, GLU)");
    }
  }

  function handleApplyToForm() {
    if (!parsed) return;
    const metricStrings: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.metrics)) {
      metricStrings[k] = String(v);
    }
    onApply({
      labType: parsed.labType,
      metrics: metricStrings,
      summary: parsed.summary || `นำเข้าจาก ${FORMAT_LABEL[parsed.format] ?? parsed.format}`,
      sourceFile,
    });
  }

  const evaluated = parsed ? evaluateLabMetrics(parsed.metrics, species) : [];

  return (
    <div className="space-y-3 rounded-xl border border-[#99F6E4] bg-[#F0FDFA]/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#042130]">
          <Sparkles className="h-4 w-4 text-[#0D9488]" />
          <span>นำเข้าผลแล็บอัตโนมัติ (CSV / PDF / OCR รูป / HL7 / ASTM)</span>
        </div>

        <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[45px] bg-[#0F766E] px-3.5 text-xs font-semibold text-white hover:bg-[#115E59]">
          <Upload className="h-3.5 w-3.5" />
          <span>เลือกไฟล์นำเข้า</span>
          <input
            type="file"
            accept=".csv,.tsv,.txt,.hl7,.astm,.json,.pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] text-[#535862]">
        <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-[#E2E8F0]">
          <FileSpreadsheet className="h-3 w-3 text-[#0D9488]" />
          CSV / HL7 / ASTM / JSON
        </span>
        <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-[#E2E8F0]">
          <FileText className="h-3 w-3 text-[#0D9488]" />
          PDF ข้อความ
        </span>
        <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-[#E2E8F0]">
          <ScanText className="h-3 w-3 text-[#0D9488]" />
          OCR จากรูปใบผลเลือด
        </span>
      </div>

      {ocrLoading && (
        <div className="rounded-lg border border-[#99F6E4] bg-white px-3 py-2 text-xs text-[#042130]">
          กำลังอ่านตัวอักษรจากรูปภาพด้วย OCR ({ocrProgress}%)...
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
            <div
              className="h-full bg-[#0D9488] transition-all"
              style={{ width: `${ocrProgress}%` }}
            />
          </div>
        </div>
      )}

      <div>
        <textarea
          rows={3}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="หรือวางข้อความผลแล็บ / สลิป OCR / HL7 v2 / ASTM / CSV ที่นี่ เช่น BUN: 24.5  CREA: 1.9  ALT: 145"
          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-[11px] text-[#042130]"
        />
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#535862]">
            {sourceFile ? `ไฟล์ที่เลือก: ${sourceFile.name}` : "รองรับวางข้อความหลายบรรทัด"}
          </span>
          <Button
            type="button"
            variant="outline"
            onClick={handleAnalyzeText}
            disabled={!rawText.trim() || ocrLoading}
            className="min-h-[34px] px-3 py-1 text-xs"
          >
            วิเคราะห์ข้อความ
          </Button>
        </div>
      </div>

      {parsed && evaluated.length > 0 && (
        <div className="space-y-2 rounded-lg border border-[#CBD5E1] bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#042130]">
              ตรวจพบ {evaluated.length} ค่า · รูปแบบ {FORMAT_LABEL[parsed.format] ?? parsed.format}
            </p>
            <Button
              type="button"
              onClick={handleApplyToForm}
              className="min-h-[34px] px-3 py-1 text-xs"
            >
              นำค่าเข้าฟอร์มบันทึกผล
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {evaluated.map((ev) => (
              <span
                key={ev.key}
                className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                  ev.flag === "normal"
                    ? "border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]"
                    : "border-red-300 bg-red-50 text-red-800"
                }`}
              >
                {ev.key}: {ev.value} {ev.unit}
                {ev.flag === "high" ? " ▲ สูง" : ev.flag === "low" ? " ▼ ต่ำ" : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
