"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser, FileSignature, Printer, X } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { formatThaiDate } from "@/lib/utils";
import type { ConsentFormType } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const CONSENT_TEMPLATES: Record<
  ConsentFormType,
  { title: string; terms: string }
> = {
  surgery: {
    title: "หนังสือยินยอมให้ทำการผ่าตัด",
    terms:
      "ข้าพเจ้าในฐานะเจ้าของ/ผู้ดูแลสัตว์ ยินยอมให้สัตวแพทย์ดำเนินการผ่าตัดตามแผนการรักษา และรับทราบความเสี่ยงที่อาจเกิดขึ้นระหว่างหรือหลังการผ่าตัด ตลอดจนยินยอมรับผิดชอบค่าใช้จ่ายตามประเมิน",
  },
  anesthesia: {
    title: "หนังสือยินยอมให้วางยาสลบ",
    terms:
      "ข้าพเจ้ารับทราบขั้นตอนและความเสี่ยงจากการวางยาสลบ และยินยอมให้สัตวแพทย์ดำเนินการช่วยชีวิตฉุกเฉินหากมีความจำเป็นทางการแพทย์",
  },
  ipd_admit: {
    title: "หนังสือยินยอมฝากสัตว์ป่วยใน (IPD)",
    terms:
      "ข้าพเจ้ายินยอมให้นำสัตว์เลี้ยงเข้าพักรักษาตัวเป็นผู้ป่วยใน และอนุญาตให้ทีมสัตวแพทย์ดูแล ให้สารน้ำ ยา และหัตถการตามแผนการรักษา",
  },
  euthanasia: {
    title: "หนังสือยินยอมการุณยฆาต",
    terms:
      "ข้าพเจ้าได้รับการอธิบายจากสัตวแพทย์อย่างครบถ้วนและตัดสินใจยินยอมให้ดำเนินการตามหลักจรรยาบรรณวิชาชีพสัตวแพทย์",
  },
  general: {
    title: "หนังสือยินยอมรับการรักษาทั่วไป",
    terms:
      "ข้าพเจ้ายินยอมให้คลินิกดำเนินการตรวจวินิจฉัยและรักษาสัตว์เลี้ยงตามดุลยพินิจของสัตวแพทย์",
  },
};

interface ConsentModalProps {
  open: boolean;
  visitId: string;
  petId: string;
  petName: string;
  petHn: string;
  ownerId: string;
  ownerName: string;
  onClose: () => void;
}

export function ConsentModal({
  open,
  visitId,
  petId,
  petName,
  petHn,
  ownerId,
  ownerName,
  onClose,
}: ConsentModalProps) {
  const [formType, setFormType] = useState<ConsentFormType>("surgery");
  const [signerName, setSignerName] = useState(ownerName);
  const [termsText, setTermsText] = useState(CONSENT_TEMPLATES.surgery.terms);
  const [saving, setSaving] = useState(false);
  const [savedSignature, setSavedSignature] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setSignerName(ownerName);
    setTermsText(CONSENT_TEMPLATES[formType].terms);
    setSavedSignature(null);
    hasStrokeRef.current = false;
  }, [open, ownerName, formType]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawingRef.current = true;
    hasStrokeRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#042130";
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function handlePointerUp() {
    drawingRef.current = false;
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    hasStrokeRef.current = false;
  }

  async function handleSave() {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokeRef.current || !signerName.trim()) {
      toast.error("กรุณากรอกชื่อผู้ลงนามและเซ็นชื่อบนช่องลายเซ็น");
      return;
    }

    const dataUrl = canvas.toDataURL("image/png");
    const supabase = getSupabaseClient();
    setSaving(true);
    try {
      if (supabase) {
        const { error } = await supabase.from("consent_forms").insert({
          visit_id: visitId,
          pet_id: petId,
          owner_id: ownerId,
          form_type: formType,
          title: CONSENT_TEMPLATES[formType].title,
          terms_text: termsText,
          signer_name: signerName.trim(),
          signature_data_url: dataUrl,
        });
        if (error) throw new Error(error.message);
      }
      setSavedSignature(dataUrl);
      toast.success("บันทึกใบยินยอมพร้อมลายเซ็นเรียบร้อย");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกใบยินยอมไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="ใบยินยอมการรักษา"
    >
      <div className="sf-card max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white print:max-h-none print:border-0 print:shadow-none">
        <div className="no-print flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
          <div className="flex items-center gap-2">
            <FileSignature className="h-5 w-5 text-[#0D9488]" />
            <h3 className="text-base font-bold text-[#042130]">
              ใบยินยอมการรักษา
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div className="no-print">
            <label className="mb-1 block text-xs font-semibold text-[#042130]">
              ประเภทเอกสาร
            </label>
            <select
              value={formType}
              onChange={(e) => setFormType(e.target.value as ConsentFormType)}
              className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
            >
              {Object.entries(CONSENT_TEMPLATES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.title}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-4 text-sm print:border-black print:bg-white">
            <h4 className="text-center text-base font-bold text-[#042130]">
              {CONSENT_TEMPLATES[formType].title}
            </h4>
            <p className="mt-1 text-center text-xs text-[#666666]">
              วันที่ {formatThaiDate(new Date())} · สัตว์เลี้ยง {petName} ({petHn})
            </p>
            <textarea
              rows={3}
              value={termsText}
              onChange={(e) => setTermsText(e.target.value)}
              className="mt-3 w-full rounded-lg border border-[#E5E5E5] bg-white p-2.5 text-xs leading-relaxed text-[#101314] print:border-0 print:p-0"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#042130]">
              ชื่อผู้ลงนาม (เจ้าของ / ผู้ดูแล)
            </label>
            <Input
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-semibold text-[#042130]">
                ลายเซ็นผู้ยินยอม
              </label>
              <button
                type="button"
                onClick={clearCanvas}
                className="no-print inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
              >
                <Eraser className="h-3.5 w-3.5" />
                ล้างลายเซ็น
              </button>
            </div>
            {savedSignature ? (
              <div className="flex flex-col items-center rounded-xl border border-[#E5E5E5] bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={savedSignature}
                  alt="ลายเซ็นผู้ยินยอม"
                  className="h-32 object-contain"
                />
                <p className="mt-1 text-xs text-[#535862]">
                  ลงชื่อ {signerName} ({formatThaiDate(new Date())})
                </p>
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                width={520}
                height={150}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="h-36 w-full touch-none rounded-xl border border-dashed border-[#0F766E] bg-white"
              />
            )}
          </div>

          <div className="no-print flex flex-wrap items-center justify-end gap-2 border-t border-[#E5E5E5] pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              ปิด
            </Button>
            {savedSignature ? (
              <Button type="button" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                พิมพ์เอกสาร
              </Button>
            ) : (
              <Button type="button" onClick={() => void handleSave()} disabled={saving}>
                {saving ? "กำลังบันทึก..." : "ยืนยันลายเซ็นและบันทึก"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
