"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Database,
  LogOut,
  Plus,
  RefreshCw,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useRealtimeTable } from "@/lib/use-realtime-table";
import {
  formatDraftTime,
  readLocalDraft,
  useAutoSaveDraft,
  useNetworkStatus,
} from "@/lib/use-offline-draft";
import { useClinic } from "@/contexts/clinic-context";
import { formatThaiDate } from "@/lib/utils";
import type {
  Cage,
  CareShift,
  IpdAdmission,
  IpdCareLog,
  Pet,
  Visit,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PrescriptionPanel } from "@/components/opd/prescription-panel";

interface AdmissionWithRel extends IpdAdmission {
  pets?: Pick<Pet, "id" | "name" | "hn_code" | "allergies"> | null;
  cages?: Pick<Cage, "id" | "cage_code" | "daily_rate"> | null;
  visits?: Pick<Visit, "id" | "visit_no" | "owner_id"> | null;
}

const SHIFT_LABEL: Record<CareShift, string> = {
  morning: "กะเช้า",
  afternoon: "กะบ่าย",
  night: "กะดึก",
};

export function IpdView() {
  const configured = isSupabaseConfigured();
  const { currentStaff, activeBranchId, refreshQueueCounts } = useClinic();
  const [admissions, setAdmissions] = useState<AdmissionWithRel[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [logs, setLogs] = useState<IpdCareLog[]>([]);
  const [loading, setLoading] = useState<boolean>(configured);
  const [confirmDischarge, setConfirmDischarge] = useState<AdmissionWithRel | null>(null);

  // Care Log form
  const [shift, setShift] = useState<CareShift>("morning");
  const [tempC, setTempC] = useState("");
  const [hr, setHr] = useState("");
  const [appetite, setAppetite] = useState("กินได้ปกติ");
  const [treatmentGiven, setTreatmentGiven] = useState("");
  const [handoverNote, setHandoverNote] = useState("");
  const [recordedBy, setRecordedBy] = useState("");
  const [savingLog, setSavingLog] = useState(false);

  // Auto-fill recordedBy from logged-in staff so staff never have to type their name manually
  useEffect(() => {
    if (currentStaff.full_name) {
      setRecordedBy((prev) => prev || currentStaff.full_name);
    }
  }, [currentStaff.full_name]);

  const isOnline = useNetworkStatus();
  const lastIpdIdRef = useRef<string | null>(null);

  const loadAdmissions = useCallback(async (silent = false) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);
    let q = supabase
      .from("ipd_admissions")
      .select(
        `
        *,
        pets:pet_id (id, name, hn_code, allergies),
        cages:cage_id (id, cage_code, daily_rate),
        visits:visit_id (id, visit_no, owner_id)
      `
      )
      .eq("status", "admitted")
      .order("admitted_at", { ascending: false });

    if (activeBranchId !== "all") {
      q = q.eq("branch_id", activeBranchId);
    }

    const { data, error } = await q;

    if (!error) {
      const list = (data ?? []) as AdmissionWithRel[];
      setAdmissions(list);
      setSelectedId((prev) =>
        prev && list.some((a) => a.id === prev) ? prev : (list[0]?.id ?? null)
      );
    }
    if (!silent) setLoading(false);
  }, [activeBranchId]);

  useEffect(() => {
    void loadAdmissions(false);
  }, [loadAdmissions]);

  const selected =
    admissions.find((a) => a.id === selectedId) ?? admissions[0] ?? null;

  const selectedAdmId = selected?.id ?? null;

  const loadSelectedLogs = useCallback(async (admId: string | null) => {
    if (!admId) {
      setLogs([]);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data } = await supabase
      .from("ipd_care_logs")
      .select("*")
      .eq("admission_id", admId)
      .order("log_time", { ascending: false });
    setLogs((data ?? []) as IpdCareLog[]);
  }, []);

  useRealtimeTable({
    channelName: "zervy-ipd-live",
    tables: ["ipd_admissions", "ipd_care_logs"],
    onChange: async () => {
      await Promise.all([
        loadAdmissions(true),
        selectedAdmId ? loadSelectedLogs(selectedAdmId) : Promise.resolve(),
      ]);
    },
    pollIntervalMs: 12000,
    enabled: configured,
  });

  interface IpdDraftPayload {
    shift: CareShift;
    tempC: string;
    hr: string;
    appetite: string;
    treatmentGiven: string;
    handoverNote: string;
  }

  const ipdDraftKey = selectedAdmId ? `zervy_ipd_draft_${selectedAdmId}` : "";
  const ipdDraftData = useMemo<IpdDraftPayload>(
    () => ({ shift, tempC, hr, appetite, treatmentGiven, handoverNote }),
    [shift, tempC, hr, appetite, treatmentGiven, handoverNote]
  );
  const ipdDraftDirty = Boolean(
    tempC.trim() || hr.trim() || treatmentGiven.trim() || handoverNote.trim()
  );

  const { lastSavedAt: ipdDraftSavedAt, clearDraft: clearIpdDraft } =
    useAutoSaveDraft<IpdDraftPayload>({
      storageKey: ipdDraftKey,
      data: ipdDraftData,
      enabled: Boolean(selectedAdmId),
      isDirty: ipdDraftDirty,
      delayMs: 450,
    });

  useEffect(() => {
    if (!selectedAdmId) {
      lastIpdIdRef.current = null;
      setLogs([]);
      return;
    }
    if (lastIpdIdRef.current !== selectedAdmId) {
      const saved = readLocalDraft<IpdDraftPayload>(
        `zervy_ipd_draft_${selectedAdmId}`
      );
      if (saved?.data) {
        setShift(saved.data.shift || "morning");
        setTempC(saved.data.tempC ?? "");
        setHr(saved.data.hr ?? "");
        setAppetite(saved.data.appetite || "กินได้ปกติ");
        setTreatmentGiven(saved.data.treatmentGiven ?? "");
        setHandoverNote(saved.data.handoverNote ?? "");
      } else {
        setTempC("");
        setHr("");
        setTreatmentGiven("");
        setHandoverNote("");
      }
      lastIpdIdRef.current = selectedAdmId;
    }
    void loadSelectedLogs(selectedAdmId);
  }, [selectedAdmId, loadSelectedLogs]);

  async function handleAddLog(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !selected) return;

    setSavingLog(true);
    try {
      const { data, error } = await supabase
        .from("ipd_care_logs")
        .insert({
          admission_id: selected.id,
          shift,
          temp_c: tempC ? Number(tempC) : null,
          heart_rate: hr ? parseInt(hr, 10) : null,
          appetite: appetite.trim() || null,
          treatment_given: treatmentGiven.trim() || null,
          handover_note: handoverNote.trim() || null,
          recorded_by_name: recordedBy.trim() || null,
        })
        .select()
        .single();

      if (error) throw new Error(error.message);
      if (data) setLogs((prev) => [data as IpdCareLog, ...prev]);
      clearIpdDraft();
      setTempC("");
      setHr("");
      setTreatmentGiven("");
      setHandoverNote("");
      toast.success("บันทึกอาการและส่งเวรแล้ว");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `${err.message} (ระบบเก็บร่างส่งเวรไว้ในเครื่องให้แล้ว)`
          : "บันทึกไม่สำเร็จ (ระบบเก็บร่างไว้ในเครื่องให้แล้ว)"
      );
    } finally {
      setSavingLog(false);
    }
  }

  async function handleDischarge(adm: AdmissionWithRel) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const now = new Date();
      const diffMs = Math.max(0, now.getTime() - new Date(adm.admitted_at).getTime());
      const nights = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      const rate = Number(adm.cages?.daily_rate ?? 600);

      await supabase.from("visit_items").insert({
        visit_id: adm.visit_id,
        item_name: `ค่าห้องสัตว์ป่วยใน IPD (${adm.cages?.cage_code ?? "IPD"})`,
        category: "boarding",
        quantity: nights,
        unit: "คืน",
        unit_price: rate,
        discount_amount: 0,
        total_price: Number((nights * rate).toFixed(2)),
      });

      await supabase
        .from("ipd_admissions")
        .update({ status: "discharged", discharged_at: now.toISOString() })
        .eq("id", adm.id);

      if (adm.cage_id) {
        await supabase
          .from("cages")
          .update({ status: "cleaning" })
          .eq("id", adm.cage_id);
      }

      await supabase
        .from("visits")
        .update({ status: "ready_for_payment", updated_at: now.toISOString() })
        .eq("id", adm.visit_id);

      toast.success(`จำหน่ายออก ${adm.pets?.name ?? ""} (${nights} คืน) ส่งหน้าการเงินแล้ว`);
      setConfirmDischarge(null);
      await Promise.all([loadAdmissions(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "จำหน่ายออกไม่สำเร็จ");
    }
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-[#0D9488]" />
          <h2 className="text-lg font-bold text-[#042130]">
            สัตว์ป่วยใน IPD ({admissions.length})
          </h2>
        </div>

        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void loadAdmissions()}
          disabled={loading || !configured}
          aria-label="รีเฟรช"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {!configured && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>ยังไม่ได้เชื่อมต่อฐานข้อมูล</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader>
            <h3 className="text-sm font-bold text-[#042130]">สัตว์ป่วยในขณะนี้</h3>
          </CardHeader>
          <div className="divide-y divide-[#E5E5E5]">
            {loading ? (
              <p className="p-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : admissions.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#666666]">
                ไม่มีสัตว์ป่วยในขณะนี้
              </p>
            ) : (
              admissions.map((adm) => (
                <button
                  key={adm.id}
                  type="button"
                  onClick={() => setSelectedId(adm.id)}
                  className={`flex min-h-[64px] w-full items-center justify-between gap-2 px-4 py-3 text-left ${
                    selected?.id === adm.id
                      ? "border-l-4 border-[#0D9488] bg-[#ECF1F5]"
                      : "hover:bg-[#F6F9FA]"
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-[#042130]">
                      {adm.pets?.name ?? "-"} ({adm.pets?.hn_code ?? "-"})
                    </p>
                    <p className="text-xs text-[#535862]">
                      เข้า {formatThaiDate(adm.admitted_at)}
                    </p>
                  </div>
                  <Badge tone="brand">{adm.cages?.cage_code ?? "IPD"}</Badge>
                </button>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-5 lg:col-span-8">
          {!selected ? (
            <Card>
              <CardBody className="py-12 text-center text-sm text-[#666666]">
                เลือกเคส Admit ด้านซ้าย หรือกด Admit จากหน้าห้องตรวจ OPD
              </CardBody>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <div>
                    <h3 className="text-base font-bold text-[#042130]">
                      {selected.pets?.name} · {selected.visits?.visit_no}
                    </h3>
                    <p className="text-xs text-[#535862]">
                      กรง {selected.cages?.cage_code ?? "IPD"} · แพทย์{" "}
                      {selected.primary_vet_name || "-"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="navy"
                    size="sm"
                    onClick={() => setConfirmDischarge(selected)}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    จำหน่ายออกและคิดเงิน
                  </Button>
                </CardHeader>

                <CardBody>
                  <form onSubmit={handleAddLog} className="space-y-3">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-xs font-semibold">กะ</label>
                        <select
                          value={shift}
                          onChange={(e) => setShift(e.target.value as CareShift)}
                          className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                        >
                          <option value="morning">กะเช้า</option>
                          <option value="afternoon">กะบ่าย</option>
                          <option value="night">กะดึก</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Temp (°C)</label>
                        <Input
                          type="number"
                          step="0.1"
                          value={tempC}
                          onChange={(e) => setTempC(e.target.value)}
                          placeholder="38.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">HR (bpm)</label>
                        <Input
                          type="number"
                          value={hr}
                          onChange={(e) => setHr(e.target.value)}
                          placeholder="100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">การกิน</label>
                        <Input
                          value={appetite}
                          onChange={(e) => setAppetite(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Input
                        value={treatmentGiven}
                        onChange={(e) => setTreatmentGiven(e.target.value)}
                        placeholder="ยา/หัตถการที่ให้ในกะนี้"
                      />
                      <Input
                        value={handoverNote}
                        onChange={(e) => setHandoverNote(e.target.value)}
                        placeholder="หมายเหตุส่งเวร"
                      />
                      <Input
                        value={recordedBy}
                        onChange={(e) => setRecordedBy(e.target.value)}
                        placeholder="ผู้บันทึก"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                            isOnline
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {isOnline ? (
                            <>
                              <Wifi className="h-3 w-3" />
                              ออนไลน์
                            </>
                          ) : (
                            <>
                              <WifiOff className="h-3 w-3" />
                              ออฟไลน์ · เก็บร่างในเครื่อง
                            </>
                          )}
                        </span>
                        {ipdDraftSavedAt && (
                          <span className="text-[#535862]">
                            บันทึกร่าง {formatDraftTime(ipdDraftSavedAt)}
                          </span>
                        )}
                      </div>
                      <Button type="submit" size="sm" disabled={savingLog}>
                        <Plus className="h-3.5 w-3.5" />
                        {savingLog ? "กำลังบันทึก..." : "บันทึกส่งเวร"}
                      </Button>
                    </div>
                  </form>
                </CardBody>
              </Card>

              {/* Add medications/items during IPD admission */}
              <PrescriptionPanel
                visitId={selected.visit_id}
                visitNo={selected.visits?.visit_no ?? "IPD"}
                visitStatus="in_progress"
                petName={selected.pets?.name ?? "-"}
                petHn={selected.pets?.hn_code ?? "-"}
                ownerName="สัตว์ป่วยใน IPD"
                onSentToBilling={loadAdmissions}
              />

              <Card>
                <CardHeader>
                  <h3 className="text-sm font-bold text-[#042130]">
                    ตารางบันทึกอาการและส่งเวร ({logs.length})
                  </h3>
                </CardHeader>
                <CardBody>
                  {logs.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#666666]">
                      ยังไม่มีบันทึกส่งเวร
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E5E5E5] text-sm">
                      {logs.map((log) => (
                        <div key={log.id} className="py-3 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="brand">{SHIFT_LABEL[log.shift]}</Badge>
                            <span className="text-xs text-[#666666]">
                              {formatThaiDate(log.log_time)}
                            </span>
                            {log.temp_c && (
                              <span className="text-xs font-semibold text-[#042130]">
                                T: {log.temp_c}°C
                              </span>
                            )}
                            {log.heart_rate && (
                              <span className="text-xs font-semibold text-[#042130]">
                                HR: {log.heart_rate}
                              </span>
                            )}
                            {log.recorded_by_name && (
                              <span className="text-xs text-[#666666]">
                                โดย {log.recorded_by_name}
                              </span>
                            )}
                          </div>
                          {log.treatment_given && (
                            <p className="mt-1 text-xs text-[#101314]">
                              ให้การรักษา: {log.treatment_given}
                            </p>
                          )}
                          {log.handover_note && (
                            <p className="mt-0.5 text-xs text-[#535862]">
                              ส่งเวร: {log.handover_note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
              {/* Confirm Discharge Modal */}
              {confirmDischarge && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
                  role="dialog"
                  aria-modal="true"
                >
                  <div className="sf-card w-full max-w-sm rounded-2xl bg-white p-6">
                    <h3 className="text-base font-bold text-[#042130]">
                      ยืนยันจำหน่ายสัตว์ป่วยออก (IPD)
                    </h3>
                    <p className="mt-2 text-sm text-[#535862]">
                      ต้องการจำหน่าย{" "}
                      <strong className="text-[#042130]">
                        {confirmDischarge.pets?.name ?? "-"}
                      </strong>{" "}
                      ออกจากกรง {confirmDischarge.cages?.cage_code ?? "IPD"}{" "}
                      และคำนวณค่าห้องส่งไปยังหน้าการเงินใช่หรือไม่?
                    </p>
                    <div className="mt-5 flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmDischarge(null)}
                      >
                        ยกเลิก
                      </Button>
                      <Button
                        type="button"
                        variant="navy"
                        size="sm"
                        onClick={() => void handleDischarge(confirmDischarge)}
                      >
                        ยืนยันจำหน่ายออก
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
