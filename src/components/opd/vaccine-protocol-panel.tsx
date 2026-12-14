"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Printer, ShieldCheck } from "lucide-react";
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
  const [nextDueDate, setNextDueDate] = useState(addDaysIso(28));
  const [autoCreateAppt, setAutoCreateAppt] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printCert, setPrintCert] = useState(false);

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
      const { error } = await supabase.from("vaccine_records").insert({
        pet_id: petId,
        visit_id: visitId,
        vaccine_name: vaccineName.trim(),
        protocol_type: protocolType,
        dose_number: doseNumber.trim() || null,
        administered_date: new Date().toISOString().slice(0, 10),
        next_due_date: nextDueDate || null,
        vet_name: vetName.trim() || null,
      });

      if (error) throw new Error(error.message);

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
            <div className="w-56 text-center">
              <div className="border-b border-black pb-6" />
              <p className="mt-1 font-semibold">{vetName || "สัตวแพทย์ผู้ตรวจรับรอง"}</p>
              <p className="text-[10px]">สัตวแพทย์ประจำคลินิก</p>
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
