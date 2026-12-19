"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarPlus, Camera, PenTool, Printer, RotateCcw, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { useClinic } from "@/contexts/clinic-context";
import { formatThaiDate } from "@/lib/utils";
import type { VaccineProtocolType, VaccineRecord } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

const PROTOCOL_PRESETS: Array<{
  label: string;
  type: VaccineProtocolType;
  intervalDays: number;
}> = [
  { label: "วัคซีนรวมสุนัข/แมว (กระตุ้น 28 วัน)", type: "vaccine", intervalDays: 28 },
  { label: "วัคซีนรวมประจำปี (+365 วัน)", type: "vaccine", intervalDays: 365 },
  { label: "วัคซีนพิษสุนัขบ้า (+365 วัน)", type: "vaccine", intervalDays: 365 },
  { label: "ถ่ายพยาธิ (+90 วัน)", type: "deworming", intervalDays: 90 },
  { label: "ป้องกันเห็บหมัด/พยาธิหนอนหัวใจ (+30 วัน)", type: "tick_flea", intervalDays: 30 },
];

interface VaccineProtocolPanelProps {
  visitId: string;
  petId: string;
  ownerId: string;
  vetName: string;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const VET_LICENSE_KEY = "zervy_vet_license_by_vet_v1";
const VET_SIGNATURE_KEY = "zervy_vet_signature_by_vet_v1";

async function compressStickerImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("อ่านไฟล์รูปภาพไม่สำเร็จ"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("ไฟล์รูปภาพไม่ถูกต้อง"));
      img.onload = () => {
        const maxSide = 760;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function VaccineProtocolPanel({
  visitId,
  petId,
  ownerId,
  vetName,
}: VaccineProtocolPanelProps) {
  const { settings } = useClinic();
  const [records, setRecords] = useState<VaccineRecord[]>([]);
  const [vaccineName, setVaccineName] = useState(PROTOCOL_PRESETS[0].label);
  const [protocolType, setProtocolType] = useState<VaccineProtocolType>("vaccine");
  const [doseNumber, setDoseNumber] = useState("เข็มที่ 1");
  const [lotNo, setLotNo] = useState("");
  const [vetLicense, setVetLicense] = useState("");
  const [stickerPhoto, setStickerPhoto] = useState<string | null>(null);
  const [vetSignature, setVetSignature] = useState<string | null>(null);
  const [showSignPad, setShowSignPad] = useState(false);
  const signCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [nextDueDate, setNextDueDate] = useState(addDaysIso(28));
  const [autoCreateAppt, setAutoCreateAppt] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printCert, setPrintCert] = useState(false);

  // Auto-load remembered vet license number (ว.XXXX) & signature (localStorage + Supabase cloud sync across devices)
  useEffect(() => {
    const cleanName = vetName.trim();
    if (!cleanName) return;

    let hasLocalLic = false;
    let hasLocalSig = false;
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(VET_LICENSE_KEY);
        if (raw) {
          const map = JSON.parse(raw) as Record<string, string>;
          if (map[cleanName]) {
            setVetLicense(map[cleanName]);
            hasLocalLic = true;
          }
        }
        const rawSig = window.localStorage.getItem(VET_SIGNATURE_KEY);
        if (rawSig) {
          const sigMap = JSON.parse(rawSig) as Record<string, string>;
          if (sigMap[cleanName]) {
            setVetSignature(sigMap[cleanName]);
            hasLocalSig = true;
          }
        }
      } catch {
        // ignore
      }
    }

    if (hasLocalLic && hasLocalSig) return;

    const supabase = getSupabaseClient();
    if (!supabase) return;

    void (async () => {
      const [vacRes, sigRes] = await Promise.all([
        !hasLocalLic
          ? supabase
              .from("vaccine_records")
              .select("vet_name")
              .ilike("vet_name", `%${cleanName}%`)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        !hasLocalSig
          ? supabase
              .from("visit_attachments")
              .select("file_url")
              .ilike("caption", `ลายเซ็นสัตวแพทย์:%${cleanName}%`)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const foundVet = (vacRes.data as { vet_name?: string | null } | null)?.vet_name;
      if (foundVet) {
        const match = foundVet.match(/ว\.\s*[A-Za-z0-9-]+/);
        if (match) setVetLicense(match[0].replace(/\s+/g, ""));
      }

      const foundSig = (sigRes.data as { file_url?: string | null } | null)?.file_url;
      if (foundSig) setVetSignature(foundSig);
    })();
  }, [vetName]);

  function handleSignPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    drawingRef.current = true;
    ctx.strokeStyle = "#042130";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    canvas.setPointerCapture(e.pointerId);
  }

  function handleSignPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    ctx.lineTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    ctx.stroke();
  }

  function handleSignPointerUp() {
    drawingRef.current = false;
  }

  function clearSignCanvas() {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function saveSignatureFromCanvas() {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    setVetSignature(dataUrl);
    setShowSignPad(false);
    if (typeof window !== "undefined" && vetName.trim()) {
      try {
        const raw = window.localStorage.getItem(VET_SIGNATURE_KEY);
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        map[vetName.trim()] = dataUrl;
        window.localStorage.setItem(VET_SIGNATURE_KEY, JSON.stringify(map));
      } catch {
        // ignore
      }
    }
    toast.success("บันทึกลายเซ็นสัตวแพทย์ประจำตัวเรียบร้อยแล้ว");
  }

  async function handleStickerUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressStickerImage(file);
      setStickerPhoto(dataUrl);
      toast.success("แนบรูปสติ๊กเกอร์/ลายเซ็นเรียบร้อย");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ");
    }
  }

  const loadRecords = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase
      .from("vaccine_records")
      .select("*")
      .eq("pet_id", petId)
      .order("administered_date", { ascending: false })
      .limit(8);
    setRecords((data ?? []) as VaccineRecord[]);
  }, [petId]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  function handlePresetChange(label: string) {
    setVaccineName(label);
    const preset = PROTOCOL_PRESETS.find((p) => p.label === label);
    if (preset) {
      setProtocolType(preset.type);
      setNextDueDate(addDaysIso(preset.intervalDays));
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !vaccineName.trim()) return;

    setSaving(true);
    try {
      const cleanVet = vetName.trim();
      const cleanLic = vetLicense.trim().replace(/^ว\.?\s*/i, "");
      const formattedVet = cleanVet
        ? cleanLic && !cleanVet.includes("ว.")
          ? `${cleanVet} (ว.${cleanLic})`
          : cleanVet
        : cleanLic
        ? `สัตวแพทย์ (ว.${cleanLic})`
        : null;

      if (typeof window !== "undefined" && cleanVet && cleanLic) {
        try {
          const raw = window.localStorage.getItem(VET_LICENSE_KEY);
          const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
          map[cleanVet] = `ว.${cleanLic}`;
          window.localStorage.setItem(VET_LICENSE_KEY, JSON.stringify(map));
        } catch {
          // ignore
        }
      }

      const { error } = await supabase.from("vaccine_records").insert({
        pet_id: petId,
        visit_id: visitId,
        vaccine_name: vaccineName.trim(),
        protocol_type: protocolType,
        dose_number: doseNumber.trim() || null,
        lot_no: lotNo.trim() || null,
        administered_date: new Date().toISOString().slice(0, 10),
        next_due_date: nextDueDate || null,
        vet_name: formattedVet,
      });

      if (error) throw new Error(error.message);

      if (stickerPhoto) {
        await supabase.from("visit_attachments").insert({
          visit_id: visitId,
          file_url: stickerPhoto,
          file_type: "other",
          caption: `สติ๊กเกอร์วัคซีน: ${vaccineName.trim()}${lotNo.trim() ? ` (Lot ${lotNo.trim()})` : ""}`,
        });
      }

      if (vetSignature) {
        await supabase.from("visit_attachments").insert({
          visit_id: visitId,
          file_url: vetSignature,
          file_type: "other",
          caption: `ลายเซ็นสัตวแพทย์: ${formattedVet || "สัตวแพทย์ผู้ฉีด"}`,
        });
      }

      if (autoCreateAppt && nextDueDate) {
        await supabase.from("appointments").insert({
          pet_id: petId,
          owner_id: ownerId,
          appointment_date: nextDueDate,
          appointment_time: "10:00",
          queue_type: "vaccine",
          reason: `กระตุ้น ${vaccineName.trim()}`,
          status: "scheduled",
        });
      }

      toast.success(
        autoCreateAppt && nextDueDate
          ? `บันทึกวัคซีนและสร้างนัดครั้งถัดไป (${formatThaiDate(nextDueDate)}) แล้ว`
          : "บันทึกประวัติวัคซีนแล้ว"
      );
      setLotNo("");
      setStickerPhoto(null);
      await loadRecords();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกวัคซีนไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
    <Card className="no-print">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#0D9488]" />
          <h3 className="text-sm font-bold text-[#042130]">
            โปรแกรมวัคซีน / ป้องกันพยาธิ ({records.length})
          </h3>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setPrintCert(true);
            setTimeout(() => window.print(), 60);
          }}
        >
          <Printer className="h-3.5 w-3.5" />
          ใบรับรองวัคซีน
        </Button>
      </CardHeader>

      <CardBody className="space-y-4">
        <form
          onSubmit={handleSave}
          className="space-y-3 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="mb-1 block text-xs font-semibold">
                โปรแกรมวัคซีน / ป้องกัน
              </label>
              <select
                value={vaccineName}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs sm:text-sm"
              >
                {PROTOCOL_PRESETS.map((p) => (
                  <option key={p.label} value={p.label}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold">เข็ม / รอบ</label>
              <Input
                value={doseNumber}
                onChange={(e) => setDoseNumber(e.target.value)}
                placeholder="เข็มที่ 1"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-semibold">
                กำหนดนัดถัดไป (อัตโนมัติ)
              </label>
              <Input
                type="date"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-semibold">
                เลขล็อตวัคซีน (Lot No.)
              </label>
              <Input
                value={lotNo}
                onChange={(e) => setLotNo(e.target.value)}
                placeholder="เช่น B24091A"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-semibold">
                เลขใบอนุญาตสัตวแพทย์ (ว.)
              </label>
              <Input
                value={vetLicense}
                onChange={(e) => setVetLicense(e.target.value)}
                placeholder="เช่น ว.12345 (จำให้อัตโนมัติ)"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-semibold">
                รูปสติ๊กเกอร์ + ลายเซ็นหมอ
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#0D9488] bg-white px-3 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA]">
                <Camera className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {stickerPhoto ? "เปลี่ยนรูปสติ๊กเกอร์" : "ถ่ายรูป / แนบรูป"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleStickerUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {stickerPhoto && (
            <div className="flex items-center gap-3 rounded-lg border border-[#99F6E4] bg-white p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={stickerPhoto}
                alt="ตัวอย่างรูปสติ๊กเกอร์วัคซีน"
                className="h-14 w-20 rounded object-cover"
              />
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-semibold text-[#042130]">
                  แนบรูปสติ๊กเกอร์วัคซีนพร้อมแสดงบนสมุดวัคซีนดิจิทัลแล้ว
                </p>
                <p className="text-[11px] text-[#535862]">
                  ลูกค้าและคลินิกปลายทางสามารถกดดูรูปยืนยันได้ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStickerPhoto(null)}
                aria-label="ลบรูปสติ๊กเกอร์"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Vet Digital Signature Row */}
          <div className="rounded-lg border border-[#E5E5E5] bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <PenTool className="h-3.5 w-3.5 text-[#0D9488]" />
                <span className="font-semibold text-[#042130]">
                  ลายเซ็นสัตวแพทย์ประจำตัว
                </span>
                {vetSignature && (
                  <Badge tone="brand">บันทึกไว้แล้ว</Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                {vetSignature && !showSignPad && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={vetSignature}
                    alt="ลายเซ็นสัตวแพทย์"
                    className="h-8 max-w-[120px] rounded border border-[#E5E5E5] bg-[#F8FAFC] px-2 object-contain"
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowSignPad((v) => !v)}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  {showSignPad
                    ? "ปิดช่องเซ็น"
                    : vetSignature
                    ? "เซ็นใหม่"
                    : "เซ็นลายเซ็นหมอ"}
                </Button>
              </div>
            </div>

            {showSignPad && (
              <div className="mt-3 space-y-2">
                <p className="text-[11px] text-[#535862]">
                  ใช้นิ้ว เมาส์ หรือปากกาแท็บเล็ตเซ็นชื่อในกรอบด้านล่าง (ระบบจะจำลายเซ็นไว้ให้ ไม่ต้องเซ็นใหม่ทุกรอบ)
                </p>
                <canvas
                  ref={signCanvasRef}
                  width={440}
                  height={130}
                  onPointerDown={handleSignPointerDown}
                  onPointerMove={handleSignPointerMove}
                  onPointerUp={handleSignPointerUp}
                  onPointerLeave={handleSignPointerUp}
                  className="h-[130px] w-full max-w-[440px] touch-none rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] cursor-crosshair"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearSignCanvas}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    ล้างกรอบ
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={saveSignatureFromCanvas}
                  >
                    บันทึกลายเซ็น
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#101314]">
              <input
                type="checkbox"
                checked={autoCreateAppt}
                onChange={(e) => setAutoCreateAppt(e.target.checked)}
                className="h-4 w-4 accent-[#0F766E]"
              />
              สร้างนัดหมายในตารางนัดอัตโนมัติ
            </label>

            <Button type="submit" size="sm" disabled={saving}>
              <CalendarPlus className="h-3.5 w-3.5" />
              {saving ? "กำลังบันทึก..." : "บันทึกวัคซีน + นัดถัดไป"}
            </Button>
          </div>
        </form>

        {records.length > 0 && (
          <div className="divide-y divide-[#E5E5E5] text-xs">
            {records.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div>
                  <span className="font-bold text-[#042130]">{r.vaccine_name}</span>
                  {r.dose_number && (
                    <span className="ml-1.5 text-[#535862]">({r.dose_number})</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[#666666]">
                    ฉีด {formatThaiDate(r.administered_date)}
                  </span>
                  {r.next_due_date && (
                    <Badge tone="brand">
                      นัด {formatThaiDate(r.next_due_date)}
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>

    {/* Printable Vaccination & Health Certificate (A5) */}
    {printCert && (
      <div className="hidden print:block">
        <div className="mx-auto w-[148mm] border border-black bg-white p-5 text-xs text-black">
          <div className="border-b border-black pb-3 text-center">
            {settings.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={settings.logo_url}
                alt={settings.clinic_name}
                className="mx-auto mb-1.5 max-h-12 max-w-[120px] object-contain"
              />
            )}
            <h2 className="text-base font-bold">
              ใบรับรองการฉีดวัคซีนและสุขภาพสัตว์
            </h2>
            <p className="text-[11px]">{settings.clinic_name}</p>
            <p className="mt-1 text-[10px]">
              วันที่ออกเอกสาร: {formatThaiDate(new Date())}
            </p>
          </div>

          <table className="my-4 w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black">
                <th className="py-1.5">วันที่ฉีด</th>
                <th className="py-1.5">วัคซีน / โปรแกรม</th>
                <th className="py-1.5">เข็มที่</th>
                <th className="py-1.5 text-right">นัดครั้งถัดไป</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id} className="border-b border-gray-300">
                  <td className="py-1.5">{formatThaiDate(r.administered_date)}</td>
                  <td className="py-1.5 font-semibold">{r.vaccine_name}</td>
                  <td className="py-1.5">{r.dose_number || "-"}</td>
                  <td className="py-1.5 text-right">
                    {r.next_due_date ? formatThaiDate(r.next_due_date) : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-8 flex justify-end">
            <div className="w-60 text-center">
              <div className="flex h-14 items-end justify-center border-b border-black pb-1">
                {vetSignature && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={vetSignature}
                    alt="ลายเซ็นสัตวแพทย์"
                    className="max-h-12 max-w-[180px] object-contain"
                  />
                )}
              </div>
              <p className="mt-1 font-semibold">
                {vetName || "สัตวแพทย์ผู้ตรวจรับรอง"}
                {vetLicense.trim() && !vetName.includes("ว.")
                  ? ` (${vetLicense.trim().startsWith("ว.") ? vetLicense.trim() : `ว.${vetLicense.trim()}`})`
                  : ""}
              </p>
              <p className="text-[10px]">สัตวแพทย์ประจำคลินิก</p>
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
