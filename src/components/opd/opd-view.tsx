"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  Camera,
  Clock,
  Copy,
  Database,
  FileSignature,
  FileText,
  FlaskConical,
  PawPrint,
  Pill,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Stethoscope,
  Thermometer,
  Trash2,
  Tv,
  Volume2,
  Wifi,
  WifiOff,
  X,
  ZoomIn,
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
import { getMetricRangeForSpecies } from "@/lib/lab-reference";
import { buildHomeCareSummary } from "@/lib/home-care";
import { sendLineNotification } from "@/lib/line-client";
import { GENDER_SYMBOL } from "@/lib/labels";
import { formatThaiDate, getBangkokStartOfDayIso } from "@/lib/utils";
import type {
  LabResult,
  Owner,
  Pet,
  TreatmentBundle,
  Visit,
  VisitAttachment,
  VisitItem,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PrescriptionPanel } from "./prescription-panel";
import { VoiceSoapBar } from "./voice-soap-bar";
import { ConsentModal } from "./consent-modal";
import { VaccineProtocolPanel } from "./vaccine-protocol-panel";

interface VisitWithRelations extends Visit {
  pets?: Pick<
    Pet,
    | "id"
    | "hn_code"
    | "name"
    | "species"
    | "breed"
    | "gender"
    | "is_neutered"
    | "dob"
    | "allergies"
    | "photo_url"
    | "weight_kg"
    | "passport_token"
  > | null;
  owners?: Pick<Owner, "id" | "member_code" | "full_name" | "phone" | "line_user_id"> | null;
}

function formatPetAge(dob?: string | null): string | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let months =
    (now.getFullYear() - birth.getFullYear()) * 12 +
    (now.getMonth() - birth.getMonth());
  if (now.getDate() < birth.getDate()) months -= 1;
  if (months < 0) return null;
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (years === 0) return `${Math.max(1, remMonths)} เดือน`;
  if (remMonths === 0) return `${years} ปี`;
  return `${years} ปี ${remMonths} เดือน`;
}

const STATUS_LABEL: Record<string, string> = {
  waiting: "รอตรวจ",
  in_progress: "กำลังตรวจ",
  ready_for_payment: "รอชำระ",
  billed: "ชำระแล้ว",
  cancelled: "ยกเลิก",
};

const SPECIES_LABEL: Record<string, string> = {
  dog: "สุนัข",
  cat: "แมว",
  exotic: "สัตว์พิเศษ",
  other: "อื่นๆ",
};

const QUICK_SOAP_TEMPLATES = [
  {
    label: "ตรวจสุขภาพ / วัคซีน",
    chief_complaint: "มาตรวจสุขภาพประจำปีและฉีดวัคซีน",
    subjective: "ร่าเริง กินอาหารและน้ำปกติ ขับถ่ายปกติ ไม่มีอาเจียนหรือท้องเสีย",
    objective: "BAR, pink MM, CRT <2s, ปอดและหัวใจปกติ, คลำช่องท้องไม่พบก้อนผิดปกติ",
    assessment: "สุขภาพแข็งแรง พร้อมรับวัคซีน",
    plan: "ฉีดวัคซีนตามโปรแกรม + ถ่ายพยาธิ/ป้องกันเห็บหมัด นัดกระตุ้นตามกำหนด",
    diagnosis: "Healthy / Routine Vaccination",
  },
  {
    label: "ท้องเสีย / อาเจียน",
    chief_complaint: "อาเจียน ถ่ายเหลว ซึม เบื่ออาหาร",
    subjective: "เริ่มมีอาการอาเจียนและถ่ายเหลว 1-2 วัน กินอาหารน้อยลง",
    objective: "ซึมเล็กน้อย, mild dehydration 5%, ช่องท้องตึงเล็กน้อย, เสียงลำไส้เพิ่ม",
    assessment: "Acute Gastroenteritis (ทางเดินอาหารอักเสบเฉียบพลัน)",
    plan: "ให้ยาลดอาเจียน ยาเคลือบกระเพาะ ยาฆ่าเชื้อ/โปรไบโอติก และปรับอาหารย่อยง่าย",
    diagnosis: "Acute Gastroenteritis",
  },
  {
    label: "ผิวหนัง / เห็บหมัด",
    chief_complaint: "คัน เกาบ่อย ขนร่วง ผิวหนังแดงเป็นผื่น",
    subjective: "เจ้าของสังเกตเห็นคันและเลียตัวบ่อย พบรอยแดง/สะเก็ดผิวหนัง",
    objective: "พบรอยแดง (erythema), สะเก็ดรังแค, ขนร่วงบางส่วน ตรวจหาปรสิตภายนอก",
    assessment: "Dermatitis / Allergic or Parasitic Skin Disease",
    plan: "ให้ยาลดคัน/ลดอักเสบ แชมพูยา และยาป้องกันเห็บหมัดไรขี้เรื้อน",
    diagnosis: "Dermatitis",
  },
  {
    label: "หวัด / ทางเดินหายใจ",
    chief_complaint: "จาม มีน้ำมูก ไอ หายใจมีเสียง",
    subjective: "มีน้ำมูกใส-ขุ่น จามบ่อย 2-3 วัน เริ่มกินน้อยลง",
    objective: "มีน้ำมูกที่จมูก, ตาแฉะเล็กน้อย, ฟังปอดปกติ/มีเสียง upper airway",
    assessment: "Upper Respiratory Tract Infection (URTI)",
    plan: "ให้ยาปฏิชีวนะ ยาลดน้ำมูก/ละลายเสมหะ และพ่นยาหากจำเป็น นัดติดตามอาการ 5-7 วัน",
    diagnosis: "Upper Respiratory Tract Infection",
  },
  {
    label: "ทำแผล / ผ่าตัดเล็ก",
    chief_complaint: "มีบาดแผล ต้องการล้างแผล/ตรวจแผล",
    subjective: "เจ้าของพามาล้างแผลและติดตามอาการ",
    objective: "ตรวจบาดแผล ขอบแผลเรียบร้อย ไม่มีหนอง/บวมแดงผิดปกติ",
    assessment: "Wound Care / Post-op Follow-up",
    plan: "ทำความสะอาดแผล ใส่ยา ใส่คอลลาร์กันเลีย และให้ยาฆ่าเชื้อ/ลดปวดกลับบ้าน",
    diagnosis: "Wound Care",
  },
];

export function OpdView() {
  const configured = isSupabaseConfigured();
  const { currentStaff, activeBranchId, refreshQueueCounts, settings } = useClinic();
  const examSectionRef = useRef<HTMLDivElement | null>(null);
  const [queue, setQueue] = useState<VisitWithRelations[]>([]);
  const [queueFilter, setQueueFilter] = useState<"active" | "done">("active");
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [history, setHistory] = useState<Visit[]>([]);
  const [historyItemsByVisit, setHistoryItemsByVisit] = useState<Record<string, VisitItem[]>>({});
  const [petLabs, setPetLabs] = useState<LabResult[]>([]);
  const [labLightboxUrl, setLabLightboxUrl] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<VisitAttachment[]>([]);

  const [loading, setLoading] = useState<boolean>(configured);
  const [saving, setSaving] = useState(false);
  const [callingVisitId, setCallingVisitId] = useState<string | null>(null);
  const [admitting, setAdmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [homeCareOpen, setHomeCareOpen] = useState(false);
  const [homeCareText, setHomeCareText] = useState("");
  const [homeCareLoading, setHomeCareLoading] = useState(false);
  const [sendingHomeCare, setSendingHomeCare] = useState(false);
  const [opdTab, setOpdTab] = useState<"exam" | "rx" | "vaccine" | "lab" | "history">("exam");
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [vetName, setVetName] = useState("");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [tempC, setTempC] = useState("");
  const [heartRate, setHeartRate] = useState("");
  const [respRate, setRespRate] = useState("");
  const [subjective, setSubjective] = useState("");
  const [objective, setObjective] = useState("");
  const [assessment, setAssessment] = useState("");
  const [plan, setPlan] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [nextVisitDate, setNextVisitDate] = useState("");

  const isOnline = useNetworkStatus();
  const lastPopulatedVisitIdRef = useRef<string | null>(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(null);

  const loadQueue = useCallback(async (silent = false) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    if (!silent) {
      setLoading(true);
      setError(null);
    }

    try {
      const startOfDay = getBangkokStartOfDayIso();

      let q = supabase
        .from("visits")
        .select(
          `
          *,
          pets:pet_id (id, hn_code, name, species, breed, gender, is_neutered, dob, allergies, photo_url, weight_kg, passport_token),
          owners:owner_id (id, member_code, full_name, phone, line_user_id)
        `
        )
        .gte("created_at", startOfDay)
        .order("created_at", { ascending: true });

      if (activeBranchId !== "all") {
        q = q.eq("branch_id", activeBranchId);
      }

      const { data, error: err } = await q;

      if (err) throw new Error(err.message);

      const list = (data ?? []) as VisitWithRelations[];
      setQueue(list);
      setSelectedVisitId((prev) =>
        prev && list.some((v) => v.id === prev) ? prev : (list[0]?.id ?? null)
      );
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "โหลดคิวตรวจไม่สำเร็จ");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => {
    void loadQueue(false);
  }, [loadQueue]);

  useRealtimeTable({
    channelName: "zervy-opd-live",
    tables: ["visits"],
    onChange: () => loadQueue(true),
    pollIntervalMs: 12000,
    enabled: configured,
  });

  const activeQueue = queue.filter(
    (v) => v.status === "waiting" || v.status === "in_progress"
  );
  const doneQueue = queue.filter(
    (v) => v.status === "ready_for_payment" || v.status === "billed"
  );
  const visibleQueue = queueFilter === "active" ? activeQueue : doneQueue;

  const selectedVisit =
    visibleQueue.find((v) => v.id === selectedVisitId) ?? visibleQueue[0] ?? null;

  const selectedVisitDbId = selectedVisit?.id ?? null;

  interface OpdDraftPayload {
    vetName: string;
    chiefComplaint: string;
    weightKg: string;
    tempC: string;
    heartRate: string;
    respRate: string;
    subjective: string;
    objective: string;
    assessment: string;
    plan: string;
    diagnosis: string;
    nextVisitDate: string;
  }

  const draftKey = selectedVisitDbId ? `zervy_opd_draft_${selectedVisitDbId}` : "";

  const currentDraftData = useMemo<OpdDraftPayload>(
    () => ({
      vetName,
      chiefComplaint,
      weightKg,
      tempC,
      heartRate,
      respRate,
      subjective,
      objective,
      assessment,
      plan,
      diagnosis,
      nextVisitDate,
    }),
    [
      vetName,
      chiefComplaint,
      weightKg,
      tempC,
      heartRate,
      respRate,
      subjective,
      objective,
      assessment,
      plan,
      diagnosis,
      nextVisitDate,
    ]
  );

  const { lastSavedAt: draftSavedAt, clearDraft: clearOpdDraft } =
    useAutoSaveDraft<OpdDraftPayload>({
      storageKey: draftKey,
      data: currentDraftData,
      enabled: Boolean(selectedVisitDbId),
      isDirty: draftDirty,
      delayMs: 450,
    });

  // Mark form dirty whenever doctor changes any field after initial population
  useEffect(() => {
    if (!selectedVisitDbId || lastPopulatedVisitIdRef.current !== selectedVisitDbId) {
      return;
    }
    setDraftDirty(true);
  }, [
    selectedVisitDbId,
    chiefComplaint,
    weightKg,
    tempC,
    heartRate,
    respRate,
    subjective,
    objective,
    assessment,
    plan,
    diagnosis,
    nextVisitDate,
  ]);

  function resetFormToVisit(visit: VisitWithRelations) {
    setVetName(visit.vet_name || currentStaff.full_name || "");
    setChiefComplaint(visit.chief_complaint ?? "");
    setWeightKg(
      visit.weight_kg != null
        ? String(visit.weight_kg)
        : visit.pets?.weight_kg != null
          ? String(visit.pets.weight_kg)
          : ""
    );
    setTempC(visit.temp_c != null ? String(visit.temp_c) : "");
    setHeartRate(visit.heart_rate != null ? String(visit.heart_rate) : "");
    setRespRate(visit.resp_rate != null ? String(visit.resp_rate) : "");
    setSubjective(visit.subjective ?? "");
    setObjective(visit.objective ?? "");
    setAssessment(visit.assessment ?? "");
    setPlan(visit.plan ?? "");
    setDiagnosis(visit.diagnosis ?? "");
    setNextVisitDate(visit.next_visit_date ?? "");
  }

  // Populate form ONLY when selected visit ID actually changes (never wipe active typing on realtime refresh!)
  useEffect(() => {
    if (!selectedVisit || !selectedVisitDbId) {
      lastPopulatedVisitIdRef.current = null;
      setHistory([]);
      setHistoryItemsByVisit({});
      setPetLabs([]);
      setAttachments([]);
      setDraftDirty(false);
      setRestoredDraftAt(null);
      return;
    }

    if (lastPopulatedVisitIdRef.current !== selectedVisitDbId) {
      const saved = readLocalDraft<OpdDraftPayload>(
        `zervy_opd_draft_${selectedVisitDbId}`
      );
      if (saved?.data) {
        setVetName(saved.data.vetName || selectedVisit.vet_name || currentStaff.full_name || "");
        setChiefComplaint(saved.data.chiefComplaint ?? "");
        setWeightKg(saved.data.weightKg ?? "");
        setTempC(saved.data.tempC ?? "");
        setHeartRate(saved.data.heartRate ?? "");
        setRespRate(saved.data.respRate ?? "");
        setSubjective(saved.data.subjective ?? "");
        setObjective(saved.data.objective ?? "");
        setAssessment(saved.data.assessment ?? "");
        setPlan(saved.data.plan ?? "");
        setDiagnosis(saved.data.diagnosis ?? "");
        setNextVisitDate(saved.data.nextVisitDate ?? "");
        setRestoredDraftAt(saved.savedAt);
        setDraftDirty(true);
      } else {
        resetFormToVisit(selectedVisit);
        setRestoredDraftAt(null);
        setDraftDirty(false);
      }
      lastPopulatedVisitIdRef.current = selectedVisitDbId;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    void (async () => {
      const [histRes, attRes, labRes] = await Promise.all([
        supabase
          .from("visits")
          .select("*")
          .eq("pet_id", selectedVisit.pet_id)
          .neq("id", selectedVisit.id)
          .order("created_at", { ascending: false })
          .limit(15),
        supabase
          .from("visit_attachments")
          .select("*")
          .eq("visit_id", selectedVisit.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("lab_results")
          .select("*")
          .eq("pet_id", selectedVisit.pet_id)
          .order("performed_at", { ascending: false })
          .limit(15),
      ]);

      const histList = (!histRes.error ? (histRes.data ?? []) : []) as Visit[];
      setHistory(histList);
      if (!attRes.error) setAttachments((attRes.data ?? []) as VisitAttachment[]);
      if (!labRes.error) setPetLabs((labRes.data ?? []) as LabResult[]);

      // Fetch prescribed medications & procedures for past visits so doctor sees what was given before
      if (histList.length > 0) {
        const histIds = histList.map((h) => h.id);
        const { data: pastItems } = await supabase
          .from("visit_items")
          .select("*")
          .in("visit_id", histIds);
        const grouped: Record<string, VisitItem[]> = {};
        for (const it of (pastItems ?? []) as VisitItem[]) {
          if (!grouped[it.visit_id]) grouped[it.visit_id] = [];
          grouped[it.visit_id].push(it);
        }
        setHistoryItemsByVisit(grouped);
      } else {
        setHistoryItemsByVisit({});
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVisitDbId, currentStaff.full_name]);

  /**
   * Call / Recall a patient directly onto the /queue-tv Smart TV BEFORE saving SOAP notes.
   * Transitions waiting -> in_progress and always bumps updated_at so recall re-announces.
   */
  async function handleCallQueue(visit: VisitWithRelations) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setCallingVisitId(visit.id);
    try {
      const targetStatus =
        visit.status === "waiting" ? "in_progress" : visit.status;

      const { error: err } = await supabase
        .from("visits")
        .update({
          status: targetStatus,
          vet_staff_id: currentStaff.id.startsWith("local-")
            ? (visit.vet_staff_id ?? null)
            : currentStaff.id,
          vet_name: vetName.trim() || visit.vet_name || currentStaff.full_name,
          updated_at: new Date().toISOString(),
        })
        .eq("id", visit.id);

      if (err) throw new Error(err.message);

      setSelectedVisitId(visit.id);
      toast.success(
        visit.status === "waiting"
          ? `เรียกคิวน้อง${visit.pets?.name ?? ""} เข้าห้องตรวจแล้ว (แจ้งบนจอ TV)`
          : visit.status === "ready_for_payment"
            ? `เรียกเจ้าของน้อง${visit.pets?.name ?? ""} รับยา/ชำระเงินซ้ำแล้ว`
            : `เรียกซ้ำน้อง${visit.pets?.name ?? ""} บนจอ TV แล้ว`
      );
      await Promise.all([loadQueue(true), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เรียกคิวไม่สำเร็จ");
    } finally {
      setCallingVisitId(null);
    }
  }

  async function saveExam(goToRx = false) {
    const supabase = getSupabaseClient();
    if (!supabase || !selectedVisit) return;

    setSaving(true);
    try {
      const nextStatus =
        selectedVisit.status === "waiting" ? "in_progress" : selectedVisit.status;

      const { error: err } = await supabase
        .from("visits")
        .update({
          vet_staff_id: currentStaff.id.startsWith("local-") ? null : currentStaff.id,
          vet_name: vetName.trim() || currentStaff.full_name,
          chief_complaint: chiefComplaint.trim() || null,
          weight_kg: weightKg ? Number(weightKg) : null,
          temp_c: tempC ? Number(tempC) : null,
          heart_rate: heartRate ? parseInt(heartRate, 10) : null,
          resp_rate: respRate ? parseInt(respRate, 10) : null,
          subjective: subjective.trim() || null,
          objective: objective.trim() || null,
          assessment: assessment.trim() || null,
          plan: plan.trim() || null,
          diagnosis: diagnosis.trim() || null,
          next_visit_date: nextVisitDate || null,
          status: nextStatus,
          branch_id: activeBranchId === "all" ? selectedVisit.branch_id ?? null : activeBranchId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedVisit.id);

      if (err) throw new Error(err.message);

      clearOpdDraft();
      setDraftDirty(false);
      setRestoredDraftAt(null);
      toast.success(`บันทึกผลตรวจ ${selectedVisit.visit_no} แล้ว`);
      if (goToRx) setOpdTab("rx");
      await Promise.all([loadQueue(true), refreshQueueCounts()]);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `${err.message} (ระบบเก็บร่างไว้ในเครื่องให้แล้ว ไม่หายครับ)`
          : "บันทึกผลตรวจไม่สำเร็จ (ระบบเก็บร่างไว้ในเครื่องให้แล้ว)"
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveExam(e: React.FormEvent) {
    e.preventDefault();
    await saveExam(false);
  }

  async function handleUploadAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const supabase = getSupabaseClient();
    if (!file || !supabase || !selectedVisit) return;

    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const filePath = `visits/${selectedVisit.id}/${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("clinic-media")
        .upload(filePath, file, { upsert: true });

      if (uploadErr) throw new Error(uploadErr.message);

      const { data: pub } = supabase.storage
        .from("clinic-media")
        .getPublicUrl(filePath);

      const { data: inserted, error: insertErr } = await supabase
        .from("visit_attachments")
        .insert({
          visit_id: selectedVisit.id,
          file_url: pub.publicUrl,
          file_type: "photo",
          caption: file.name,
        })
        .select()
        .single();

      if (insertErr) throw new Error(insertErr.message);
      if (inserted) {
        setAttachments((prev) => [inserted as VisitAttachment, ...prev]);
      }
      toast.success("แนบรูปประกอบการรักษาแล้ว");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleDeleteAttachment(id: string) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error: err } = await supabase
      .from("visit_attachments")
      .delete()
      .eq("id", id);

    if (err) {
      toast.error("ลบรูปไม่สำเร็จ");
      return;
    }
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    toast.success("ลบรูปแนบแล้ว");
  }

  async function handleAdmitIpd() {
    const supabase = getSupabaseClient();
    if (!supabase || !selectedVisit) return;

    setAdmitting(true);
    try {
      const { data: freeCage } = await supabase
        .from("cages")
        .select("id, cage_code")
        .eq("zone", "ipd")
        .eq("status", "available")
        .limit(1)
        .maybeSingle();

      const { error: admErr } = await supabase.from("ipd_admissions").insert({
        visit_id: selectedVisit.id,
        pet_id: selectedVisit.pet_id,
        branch_id:
          activeBranchId === "all"
            ? (selectedVisit.branch_id ?? currentStaff.branch_id ?? null)
            : activeBranchId,
        cage_id: freeCage?.id ?? null,
        primary_vet_name: vetName.trim() || selectedVisit.vet_name || null,
        treatment_plan: plan.trim() || selectedVisit.plan || null,
        status: "admitted",
      });

      if (admErr) throw new Error(admErr.message);

      if (freeCage?.id) {
        await supabase
          .from("cages")
          .update({ status: "occupied" })
          .eq("id", freeCage.id);
      }

      await supabase
        .from("visits")
        .update({
          visit_type: "ipd",
          status: "in_progress",
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedVisit.id);

      toast.success(
        `รับ ${selectedVisit.pets?.name ?? ""} เข้าป่วยใน IPD${freeCage?.cage_code ? ` (กรง ${freeCage.cage_code})` : ""} แล้ว`
      );
      await Promise.all([loadQueue(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Admit IPD ไม่สำเร็จ");
    } finally {
      setAdmitting(false);
    }
  }

  async function handleOpenHomeCare() {
    if (!selectedVisit) return;
    setHomeCareOpen(true);
    setHomeCareLoading(true);
    try {
      const supabase = getSupabaseClient();
      let items: VisitItem[] = [];
      if (supabase) {
        const { data } = await supabase
          .from("visit_items")
          .select("*")
          .eq("visit_id", selectedVisit.id)
          .order("created_at", { ascending: true });
        items = (data ?? []) as VisitItem[];
      }
      const hn = selectedVisit.pets?.hn_code ?? "";
      const token = selectedVisit.pets?.passport_token;
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const portalUrl =
        origin && hn
          ? `${origin}/portal/${encodeURIComponent(hn)}${token ? `?k=${encodeURIComponent(token)}` : ""}`
          : null;
      const summary = buildHomeCareSummary({
        clinicName: settings.clinic_name || "Zervy Vet",
        petName: selectedVisit.pets?.name ?? "-",
        hnCode: hn || "-",
        visitNo: selectedVisit.visit_no,
        diagnosis: diagnosis || selectedVisit.diagnosis,
        plan: plan || selectedVisit.plan,
        nextVisitDateLabel: nextVisitDate ? formatThaiDate(nextVisitDate) : null,
        items: items.map((it) => ({
          item_name: it.item_name,
          quantity: Number(it.quantity ?? 1),
          unit: it.unit || "",
          usage_instruction: it.usage_instruction,
        })),
        portalUrl,
      });
      setHomeCareText(summary);
    } catch {
      toast.error("ไม่สามารถเตรียมใบคำแนะนำได้");
    } finally {
      setHomeCareLoading(false);
    }
  }

  async function handleSendHomeCareLine() {
    if (!selectedVisit || !homeCareText.trim()) return;
    setSendingHomeCare(true);
    try {
      const res = await sendLineNotification({
        lineUserId: selectedVisit.owners?.line_user_id ?? null,
        recipientLabel: `${selectedVisit.owners?.full_name ?? "เจ้าของ"} (${selectedVisit.pets?.name ?? "-"})`,
        message: homeCareText.trim(),
        refType: "home_care",
        refId: selectedVisit.id,
      });
      if (res.ok) {
        toast.success(
          res.status === "sent"
            ? "ส่งคำแนะนำกลับบ้านเข้า LINE เจ้าของแล้ว"
            : "บันทึกจำลองการส่ง LINE แล้ว (ยังไม่ได้ตั้งค่า LINE Token)"
        );
        setHomeCareOpen(false);
      } else {
        toast.error(res.note || "ส่ง LINE ไม่สำเร็จ");
      }
    } finally {
      setSendingHomeCare(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      {/* Top Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Stethoscope className="h-5 w-5 text-[#0D9488]" />
          <h2 className="text-lg font-bold text-[#042130] sm:text-xl">
            คิวตรวจวันนี้{" "}
            <span className="text-[#0D9488]">
              (รอตรวจ {activeQueue.length} / ทั้งหมด {queue.length})
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={
              activeBranchId !== "all"
                ? `/queue-tv?branch=${encodeURIComponent(activeBranchId)}`
                : "/queue-tv"
            }
            target="_blank"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[45px] border border-[#CCCCCC] bg-white px-3.5 text-xs font-semibold text-[#042130] transition-colors hover:border-[#0D9488] hover:text-[#0F766E]"
            title="เปิดหน้าจอทีวีเรียกคิว"
          >
            <Tv className="h-4 w-4 text-[#0D9488]" />
            <span className="hidden sm:inline">จอ TV เรียกคิว</span>
          </Link>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void loadQueue(false)}
            disabled={loading || !configured}
            aria-label="รีเฟรชคิวตรวจ"
            title="รีเฟรชคิวตรวจ"
          >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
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

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split: Left Queue + Right Exam Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Today's Queue */}
        <Card className="no-print lg:col-span-4">
          <CardHeader className="flex flex-col items-stretch gap-2.5">
            <h3 className="text-sm font-bold text-[#042130]">รายการคิว OPD</h3>
            <div className="grid grid-cols-2 rounded-full border border-[#E5E5E5] bg-[#F6F9FA] p-1">
              <button
                type="button"
                onClick={() => setQueueFilter("active")}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  queueFilter === "active"
                    ? "bg-[#0F766E] text-white"
                    : "text-[#535862] hover:text-[#042130]"
                }`}
              >
                รอตรวจ ({activeQueue.length})
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter("done")}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  queueFilter === "done"
                    ? "bg-[#0F766E] text-white"
                    : "text-[#535862] hover:text-[#042130]"
                }`}
              >
                ส่งการเงินแล้ว ({doneQueue.length})
              </button>
            </div>
          </CardHeader>
          <div className="max-h-[70vh] divide-y divide-[#E5E5E5] overflow-y-auto">
            {loading ? (
              <div className="space-y-3 p-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="flex items-center justify-between gap-3">
                    <div className="flex-1 space-y-2">
                      <div className="sf-skeleton h-3.5 w-2/3 rounded" />
                      <div className="sf-skeleton h-3 w-1/2 rounded" />
                    </div>
                    <div className="sf-skeleton h-5 w-14 rounded-full" />
                  </div>
                ))}
              </div>
            ) : visibleQueue.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#666666]">
                {queueFilter === "active"
                  ? "ไม่มีคิวรอตรวจในขณะนี้ (เคลียร์คิวครบแล้ว)"
                  : "ยังไม่มีเคสที่ส่งไปหน้าการเงินวันนี้"}
              </p>
            ) : (
              visibleQueue.map((visit) => {
                const active = selectedVisit?.id === visit.id;
                const pet = visit.pets;
                return (
                  <button
                    key={visit.id}
                    type="button"
                    onClick={() => {
                      setSelectedVisitId(visit.id);
                      if (typeof window !== "undefined" && window.innerWidth < 1024) {
                        setTimeout(() => {
                          examSectionRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                        }, 60);
                      }
                    }}
                    className={`flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                      active
                        ? "border-l-4 border-[#0D9488] bg-[#ECF1F5]"
                        : "hover:bg-[#F6F9FA]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-[#042130]">
                          {pet?.name ?? "ไม่ระบุชื่อสัตว์"}
                        </p>
                        {pet?.allergies && (
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 text-red-600"
                            aria-label="มีประวัติแพ้ยา"
                          />
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#535862]">
                        {visit.visit_no} · {visit.owners?.full_name ?? "-"}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <Badge tone={visit.status === "in_progress" ? "brand" : "neutral"}>
                        {STATUS_LABEL[visit.status] ?? visit.status}
                      </Badge>
                      {visit.status === "waiting" && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCallQueue(visit);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              void handleCallQueue(visit);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-[#0F766E] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#115E59]"
                        >
                          <Volume2 className="h-3 w-3" />
                          {callingVisitId === visit.id ? "กำลังเรียก..." : "เรียกคิว"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Right: Exam Form + History Timeline */}
        <div ref={examSectionRef} className="min-w-0 space-y-5 scroll-mt-20 lg:col-span-8">
          {!selectedVisit ? (
            <Card>
              <CardBody className="py-12 text-center text-sm text-[#666666]">
                เลือกเคสจากคิวด้านซ้ายเพื่อเริ่มบันทึกการตรวจ
              </CardBody>
            </Card>
          ) : (
            <>
              {/* Sticky Patient Banner + Allergy Strip + Tab Switcher (always visible while scrolling) */}
              <div className="no-print sticky top-[68px] z-20 overflow-hidden rounded-2xl border border-[#D4E3EE] bg-white/95 shadow-sm backdrop-blur-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#ECF1F5] text-[#0F766E]">
                      {selectedVisit.pets?.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={selectedVisit.pets.photo_url}
                          alt={selectedVisit.pets.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <PawPrint className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-base font-bold text-[#042130]">
                          {selectedVisit.pets?.name ?? "-"}
                        </h3>
                        <Badge tone="neutral">
                          {selectedVisit.pets?.hn_code ?? "-"}
                        </Badge>
                        <Badge tone="brand">{selectedVisit.visit_no}</Badge>
                        {(weightKg || selectedVisit.pets?.weight_kg != null) && (
                          <span className="rounded-full bg-[#ECF1F5] px-2 py-0.5 text-[11px] font-bold text-[#042130]">
                            {weightKg || selectedVisit.pets?.weight_kg} กก.
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#535862]">
                        {SPECIES_LABEL[selectedVisit.pets?.species ?? ""] ?? "-"}
                        {selectedVisit.pets?.breed
                          ? ` · ${selectedVisit.pets.breed}`
                          : ""}
                        {" · "}
                        {GENDER_SYMBOL[selectedVisit.pets?.gender ?? "unknown"]}
                        {selectedVisit.pets?.is_neutered ? " ทำหมัน" : ""}
                        {formatPetAge(selectedVisit.pets?.dob)
                          ? ` · ${formatPetAge(selectedVisit.pets?.dob)}`
                          : ""}
                        {" · "}
                        {selectedVisit.owners?.full_name ?? "-"} (
                        {selectedVisit.owners?.phone ?? "-"})
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedVisit.status !== "billed" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={callingVisitId === selectedVisit.id}
                        onClick={() => void handleCallQueue(selectedVisit)}
                        className="bg-[#0F766E] text-white hover:bg-[#115E59]"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {callingVisitId === selectedVisit.id
                          ? "กำลังเรียก..."
                          : selectedVisit.status === "waiting"
                            ? "เรียกคิวเข้าห้องตรวจ"
                            : "เรียกซ้ำบนจอ TV"}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleOpenHomeCare()}
                    >
                      <Send className="h-3.5 w-3.5 text-[#0D9488]" />
                      คำแนะนำกลับบ้าน
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setConsentOpen(true)}
                    >
                      <FileSignature className="h-3.5 w-3.5" />
                      ใบยินยอม
                    </Button>
                    {selectedVisit.visit_type !== "ipd" &&
                      selectedVisit.status !== "billed" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={admitting}
                          onClick={() => void handleAdmitIpd()}
                        >
                          <Activity className="h-3.5 w-3.5" />
                          {admitting ? "กำลังบันทึก..." : "รับป่วยใน IPD"}
                        </Button>
                      )}
                  </div>
                </div>

                {/* High-Visibility Persistent Allergy Alert Strip */}
                {selectedVisit.pets?.allergies && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 border-t border-red-200 bg-red-600 px-4 py-1.5 text-xs font-semibold text-white sm:px-5"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>แจ้งเตือนแพ้ยา: {selectedVisit.pets.allergies}</span>
                  </div>
                )}

                {/* Compact 5-Tab Workspace Switcher docked inside sticky banner */}
                <div className="flex flex-wrap items-center gap-1 border-t border-[#E5E5E5] bg-[#F6F9FA] px-3 py-1.5 sm:px-4">
                  {(
                    [
                      ["exam", "ตรวจ & SOAP"],
                      ["rx", "สั่งจ่ายยา / ชุดรักษา"],
                      ["vaccine", "วัคซีน"],
                      ["lab", `ผล Lab (${petLabs.length})`],
                      ["history", `ประวัติ (${history.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOpdTab(key)}
                      className={`min-h-[34px] rounded-[45px] px-3.5 text-xs font-semibold transition-colors ${
                        opdTab === key
                          ? "bg-[#0F766E] text-white shadow-xs"
                          : "text-[#535862] hover:bg-white hover:text-[#042130]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* TAB 1: Vitals + SOAP Form */}
              {opdTab === "exam" && (
              <Card key="tab-exam" className="no-print sf-tab-enter">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Thermometer className="h-4 w-4 text-[#0D9488]" />
                      <h3 className="text-sm font-bold text-[#042130]">
                        สัญญาณชีพและบันทึก SOAP
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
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
                      {draftSavedAt && (
                        <span className="text-[11px] text-[#535862]">
                          {restoredDraftAt ? "กู้คืนร่างล่าสุด " : "บันทึกร่างอัตโนมัติ "}
                          {formatDraftTime(draftSavedAt)}
                        </span>
                      )}
                      {(draftSavedAt || restoredDraftAt) && selectedVisit && (
                        <button
                          type="button"
                          onClick={() => {
                            clearOpdDraft();
                            resetFormToVisit(selectedVisit);
                            setDraftDirty(false);
                            setRestoredDraftAt(null);
                            toast.info("ล้างร่างและโหลดข้อมูลล่าสุดจากระบบแล้ว");
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-[#CCCCCC] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#535862] hover:border-red-300 hover:text-red-700"
                        >
                          <RotateCcw className="h-3 w-3" />
                          ล้างร่าง
                        </button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardBody>
                  <form onSubmit={handleSaveExam} className="space-y-4">
                    <VoiceSoapBar
                      species={selectedVisit.pets?.species ?? undefined}
                      breed={selectedVisit.pets?.breed ?? null}
                      weightKg={
                        weightKg
                          ? Number(weightKg)
                          : selectedVisit.pets?.weight_kg ?? null
                      }
                      onApply={(parsed) => {
                        if (parsed.chief_complaint) setChiefComplaint(parsed.chief_complaint);
                        if (parsed.subjective) setSubjective(parsed.subjective);
                        if (parsed.objective) setObjective(parsed.objective);
                        if (parsed.assessment) setAssessment(parsed.assessment);
                        if (parsed.plan) setPlan(parsed.plan);
                        if (parsed.diagnosis) setDiagnosis(parsed.diagnosis);
                        if (parsed.temp_c) setTempC(parsed.temp_c);
                        if (parsed.weight_kg) setWeightKg(parsed.weight_kg);
                      }}
                    />

                    {/* 1-Click Quick Clinical SOAP Templates */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#535862]">
                        <Sparkles className="h-3.5 w-3.5 text-[#0D9488]" />
                        เทมเพลตด่วน:
                      </span>
                      {QUICK_SOAP_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() => {
                            setChiefComplaint(tpl.chief_complaint);
                            setSubjective(tpl.subjective);
                            setObjective(tpl.objective);
                            setAssessment(tpl.assessment);
                            setPlan(tpl.plan);
                            setDiagnosis(tpl.diagnosis);
                            toast.success(`ใส่เทมเพลต "${tpl.label}" แล้ว`);
                          }}
                          className="rounded-full border border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-1 text-[11px] font-medium text-[#0F766E] transition-colors hover:bg-[#CCFBF1]"
                        >
                          + {tpl.label}
                        </button>
                      ))}
                    </div>

                    {/* Vitals row */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          น้ำหนัก (กก.)
                        </label>
                        <Input
                          type="number"
                          step="0.1"
                          value={weightKg}
                          onChange={(e) => setWeightKg(e.target.value)}
                          placeholder="0.0"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          อุณหภูมิ (°C)
                        </label>
                        <Input
                          type="number"
                          step="0.1"
                          value={tempC}
                          onChange={(e) => setTempC(e.target.value)}
                          placeholder="38.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          ชีพจร (bpm)
                        </label>
                        <Input
                          type="number"
                          value={heartRate}
                          onChange={(e) => setHeartRate(e.target.value)}
                          placeholder="100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          หายใจ (rpm)
                        </label>
                        <Input
                          type="number"
                          value={respRate}
                          onChange={(e) => setRespRate(e.target.value)}
                          placeholder="24"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          อาการสำคัญ
                        </label>
                        <Input
                          value={chiefComplaint}
                          onChange={(e) => setChiefComplaint(e.target.value)}
                          placeholder="ซึม เบื่ออาหาร อาเจียน..."
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          สัตวแพทย์ผู้ตรวจ
                        </label>
                        <Input
                          value={vetName}
                          onChange={(e) => setVetName(e.target.value)}
                          placeholder="น.สพ. / สพ.ญ."
                        />
                      </div>
                    </div>

                    {/* SOAP Grid */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          S · ประวัติ
                        </label>
                        <textarea
                          rows={2}
                          value={subjective}
                          onChange={(e) => setSubjective(e.target.value)}
                          className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3 py-2 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          O · ตรวจร่างกาย
                        </label>
                        <textarea
                          rows={2}
                          value={objective}
                          onChange={(e) => setObjective(e.target.value)}
                          className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3 py-2 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          A · ประเมินอาการ
                        </label>
                        <textarea
                          rows={2}
                          value={assessment}
                          onChange={(e) => setAssessment(e.target.value)}
                          className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3 py-2 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          P · แผนการรักษา
                        </label>
                        <textarea
                          rows={2}
                          value={plan}
                          onChange={(e) => setPlan(e.target.value)}
                          className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3 py-2 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Diagnosis + Next Visit */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#042130]">
                          วินิจฉัยโรค
                        </label>
                        <Input
                          value={diagnosis}
                          onChange={(e) => setDiagnosis(e.target.value)}
                          placeholder="ระบุโรคหรือภาวะที่วินิจฉัย"
                        />
                      </div>
                      <div>
                        <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#042130]">
                          <Calendar className="h-3.5 w-3.5 text-[#0D9488]" />
                          นัดตรวจครั้งถัดไป
                        </label>
                        <Input
                          type="date"
                          value={nextVisitDate}
                          onChange={(e) => setNextVisitDate(e.target.value)}
                        />
                      </div>
                    </div>

                    {/* Attachments */}
                    <div className="space-y-2 border-t border-[#E5E5E5] pt-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#042130]">
                          รูปประกอบการรักษา ({attachments.length})
                        </span>
                        <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[45px] border border-[#0F766E] px-3.5 py-1 text-xs font-semibold text-[#0F766E] hover:bg-[#F6F9FA]">
                          <Camera className="h-3.5 w-3.5" />
                          {uploading ? "กำลังอัปโหลด..." : "แนบรูปแผล / อาการ"}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploading}
                            onChange={handleUploadAttachment}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      {attachments.length > 0 && (
                        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                          {attachments.map((att) => (
                            <div
                              key={att.id}
                              className="group relative overflow-hidden rounded-lg border border-[#E5E5E5]"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={att.file_url}
                                alt={att.caption ?? "รูปประกอบการรักษา"}
                                className="h-20 w-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => void handleDeleteAttachment(att.id)}
                                aria-label="ลบรูป"
                                className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-[#042130]/75 text-white hover:bg-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap justify-end gap-2 border-t border-[#E5E5E5] pt-4">
                      <Button type="submit" variant="outline" disabled={saving}>
                        <Save className="h-4 w-4" />
                        {saving ? "กำลังบันทึก..." : "บันทึกการตรวจ"}
                      </Button>
                      <Button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveExam(true)}
                      >
                        บันทึก & สั่งจ่ายยา
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </form>
                </CardBody>
              </Card>
              )}

              {/* TAB 2: Prescription & Drug Label */}
              {opdTab === "rx" && (
              <PrescriptionPanel
                visitId={selectedVisit.id}
                visitNo={selectedVisit.visit_no}
                visitStatus={selectedVisit.status}
                petName={selectedVisit.pets?.name ?? "-"}
                petHn={selectedVisit.pets?.hn_code ?? "-"}
                petSpecies={selectedVisit.pets?.species ?? null}
                petBreed={selectedVisit.pets?.breed ?? null}
                petWeightKg={
                  weightKg
                    ? Number(weightKg)
                    : selectedVisit.pets?.weight_kg ?? null
                }
                petAllergies={selectedVisit.pets?.allergies ?? null}
                ownerName={selectedVisit.owners?.full_name ?? "-"}
                passportToken={selectedVisit.pets?.passport_token ?? null}
                onSentToBilling={async () => {
                  await Promise.all([loadQueue(), refreshQueueCounts()]);
                }}
                onApplyBundleSoap={(bundle: TreatmentBundle) => {
                  if (bundle.diagnosis_template) setDiagnosis(bundle.diagnosis_template);
                  if (bundle.soap_subjective) setSubjective(bundle.soap_subjective);
                  if (bundle.soap_objective) setObjective(bundle.soap_objective);
                  if (bundle.soap_assessment) setAssessment(bundle.soap_assessment);
                  if (bundle.soap_plan) setPlan(bundle.soap_plan);
                }}
              />
              )}

              {/* TAB 3: Vaccine & Deworming Protocol */}
              {opdTab === "vaccine" && (
              <VaccineProtocolPanel
                visitId={selectedVisit.id}
                petId={selectedVisit.pet_id}
                ownerId={selectedVisit.owner_id}
                vetName={vetName || currentStaff.full_name}
              />
              )}

              {/* Digital Consent Modal */}
              <ConsentModal
                open={consentOpen}
                visitId={selectedVisit.id}
                petId={selectedVisit.pet_id}
                petName={selectedVisit.pets?.name ?? "-"}
                petHn={selectedVisit.pets?.hn_code ?? "-"}
                ownerId={selectedVisit.owner_id}
                ownerName={selectedVisit.owners?.full_name ?? "-"}
                onClose={() => setConsentOpen(false)}
              />

              {/* TAB 4: Pet Lab & X-Ray History directly inside OPD */}
              {opdTab === "lab" && (
                <Card key="tab-lab" className="no-print sf-tab-enter">
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <FlaskConical className="h-4 w-4 text-[#0D9488]" />
                      <h3 className="text-sm font-bold text-[#042130]">
                        ผลตรวจ Lab & X-Ray ของ {selectedVisit.pets?.name ?? "-"} ({petLabs.length})
                      </h3>
                    </div>
                  </CardHeader>
                  <CardBody>
                    {petLabs.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#666666]">
                        ยังไม่มีผลตรวจ Lab / X-Ray ของสัตว์เลี้ยงตัวนี้
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {petLabs.map((lab) => {
                          const json = (lab.results_json ?? {}) as Record<string, number>;
                          return (
                            <div
                              key={lab.id}
                              className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4"
                            >
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#042130]">
                                  {formatThaiDate(lab.performed_at)}
                                </span>
                                <Badge tone="brand">{lab.lab_type.toUpperCase()}</Badge>
                              </div>
                              {Object.keys(json).length > 0 && (
                                <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                                  {Object.entries(json).map(([k, v]) => {
                                    const range = getMetricRangeForSpecies(
                                      k,
                                      selectedVisit.pets?.species
                                    );
                                    const num = Number(v);
                                    const abnormal =
                                      range != null && (num < range.min || num > range.max);
                                    return (
                                      <div
                                        key={k}
                                        className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                                          abnormal
                                            ? "border-red-300 bg-red-50 text-red-800"
                                            : "border-[#E5E5E5] bg-white text-[#042130]"
                                        }`}
                                      >
                                        <span className="font-bold">{k}:</span>{" "}
                                        <span className="font-extrabold">{num}</span>{" "}
                                        {range && (
                                          <span className="text-[10px] opacity-75">
                                            {range.unit} (ปกติ {range.min}-{range.max})
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {lab.summary && (
                                <p className="text-xs text-[#535862]">{lab.summary}</p>
                              )}
                              {lab.attachment_url && (
                                <button
                                  type="button"
                                  onClick={() => setLabLightboxUrl(lab.attachment_url)}
                                  className="mt-2 inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#0F766E] bg-white px-3 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA]"
                                >
                                  <ZoomIn className="h-3.5 w-3.5" />
                                  ดูภาพ X-Ray / ไฟล์แนบ
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardBody>
                </Card>
              )}

              {/* TAB 5: Rich Clinical History Timeline (Vitals + SOAP + Past Medications) */}
              {opdTab === "history" && (
              <Card key="tab-history" className="no-print sf-tab-enter">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#0D9488]" />
                    <h3 className="text-sm font-bold text-[#042130]">
                      ประวัติการรักษาและยาที่เคยได้รับ ({history.length})
                    </h3>
                  </div>
                </CardHeader>
                <CardBody>
                  {history.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#666666]">
                      ยังไม่มีประวัติการรักษาก่อนหน้า
                    </p>
                  ) : (
                    <ol className="space-y-4 border-l-2 border-[#99F6E4] pl-4">
                      {history.map((item) => {
                        const pastItems = historyItemsByVisit[item.id] ?? [];
                        const todayWt = weightKg ? Number(weightKg) : null;
                        const wtDiff =
                          todayWt != null && item.weight_kg != null
                            ? Number((todayWt - Number(item.weight_kg)).toFixed(2))
                            : null;
                        return (
                          <li
                            key={item.id}
                            className="relative rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-sm"
                          >
                            <span className="absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-white bg-[#0D9488]" />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-[#042130]">
                                  {formatThaiDate(item.created_at)}
                                </span>
                                <Badge tone="neutral">{item.visit_no}</Badge>
                                {item.vet_name && (
                                  <span className="text-xs text-[#535862]">
                                    โดย {item.vet_name}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                {item.weight_kg != null && (
                                  <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-[#042130] ring-1 ring-[#E5E5E5]">
                                    {item.weight_kg} กก.
                                    {wtDiff != null && wtDiff !== 0 && (
                                      <span
                                        className={
                                          wtDiff > 0 ? " ml-1 text-emerald-700" : " ml-1 text-red-600"
                                        }
                                      >
                                        ({wtDiff > 0 ? `+${wtDiff}` : wtDiff})
                                      </span>
                                    )}
                                  </span>
                                )}
                                {item.temp_c != null && (
                                  <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-[#042130] ring-1 ring-[#E5E5E5]">
                                    {item.temp_c} °C
                                  </span>
                                )}
                              </div>
                            </div>

                            <p className="mt-2 text-xs font-semibold text-[#0F766E]">
                              <FileText className="mr-1 inline h-3.5 w-3.5" />
                              วินิจฉัย: {item.diagnosis || item.chief_complaint || "ไม่ระบุ"}
                            </p>

                            {(item.subjective || item.objective || item.assessment || item.plan) && (
                              <div className="mt-2 grid grid-cols-1 gap-1.5 rounded-lg bg-white p-2.5 text-xs text-[#535862] sm:grid-cols-2">
                                {item.subjective && (
                                  <p>
                                    <strong className="text-[#042130]">S:</strong> {item.subjective}
                                  </p>
                                )}
                                {item.objective && (
                                  <p>
                                    <strong className="text-[#042130]">O:</strong> {item.objective}
                                  </p>
                                )}
                                {item.assessment && (
                                  <p>
                                    <strong className="text-[#042130]">A:</strong> {item.assessment}
                                  </p>
                                )}
                                {item.plan && (
                                  <p>
                                    <strong className="text-[#042130]">P:</strong> {item.plan}
                                  </p>
                                )}
                              </div>
                            )}

                            {pastItems.length > 0 && (
                              <div className="mt-2.5">
                                <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#042130]">
                                  <Pill className="h-3 w-3 text-[#0D9488]" />
                                  ยาและหัตถการที่เคยได้รับ ({pastItems.length})
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {pastItems.map((pi) => (
                                    <span
                                      key={pi.id}
                                      className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-2 py-1 text-[11px] text-[#0F766E]"
                                    >
                                      <span className="font-semibold">{pi.item_name}</span> ×{" "}
                                      {pi.quantity} {pi.unit || ""}
                                      {pi.usage_instruction ? ` · ${pi.usage_instruction}` : ""}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </CardBody>
              </Card>
              )}

              {/* Lightbox for Lab X-Ray inside OPD */}
              {labLightboxUrl && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/90 p-4"
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setLabLightboxUrl(null)}
                >
                  <button
                    type="button"
                    onClick={() => setLabLightboxUrl(null)}
                    aria-label="ปิดภาพขยาย"
                    className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                  >
                    <X className="h-6 w-6" />
                  </button>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={labLightboxUrl}
                    alt="ภาพ X-Ray ขยายใหญ่"
                    className="max-h-[88vh] max-w-[92vw] rounded-lg object-contain"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              )}

              {/* Home-Care Summary Modal (Copy / 1-Click Send LINE) */}
              {homeCareOpen && (
                <div
                  className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/70 p-4"
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setHomeCareOpen(false)}
                >
                  <div
                    className="sf-card w-full max-w-xl rounded-2xl bg-white p-6"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-[#042130]">
                          ใบคำแนะนำดูแลกลับบ้าน · {selectedVisit.pets?.name ?? "-"}
                        </h4>
                        <p className="text-xs text-[#535862]">
                          {selectedVisit.owners?.line_user_id
                            ? "เชื่อมต่อ LINE OA แล้ว พร้อมส่งเข้าแชทเจ้าของได้ทันที"
                            : "เจ้าของยังไม่ได้ผูก LINE OA (ระบบจะบันทึกจำลองหรือกดคัดลอกส่งเองได้)"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setHomeCareOpen(false)}
                        aria-label="ปิดหน้าต่าง"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F6F9FA] text-[#535862] hover:bg-[#E5E5E5]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {homeCareLoading ? (
                      <div className="mt-4 space-y-2">
                        <div className="sf-skeleton h-4 w-2/3 rounded" />
                        <div className="sf-skeleton h-32 w-full rounded-xl" />
                      </div>
                    ) : (
                      <textarea
                        rows={10}
                        value={homeCareText}
                        onChange={(e) => setHomeCareText(e.target.value)}
                        className="mt-4 w-full rounded-xl border border-[#CCCCCC] bg-[#FAFAFA] p-3 text-xs leading-relaxed text-[#101314] focus:border-[#0D9488] focus:bg-white focus:outline-none"
                      />
                    )}

                    <div className="mt-4 flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          if (typeof navigator !== "undefined" && navigator.clipboard) {
                            void navigator.clipboard.writeText(homeCareText);
                            toast.success("คัดลอกข้อความคำแนะนำกลับบ้านแล้ว");
                          }
                        }}
                        disabled={homeCareLoading || !homeCareText.trim()}
                      >
                        <Copy className="h-4 w-4" />
                        คัดลอกข้อความ
                      </Button>
                      <Button
                        type="button"
                        disabled={homeCareLoading || sendingHomeCare || !homeCareText.trim()}
                        onClick={() => void handleSendHomeCareLine()}
                      >
                        <Send className="h-4 w-4" />
                        {sendingHomeCare ? "กำลังส่ง..." : "ส่งเข้า LINE เจ้าของ"}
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
