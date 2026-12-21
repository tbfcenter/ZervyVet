"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  ExternalLink,
  Plus,
  Printer,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { nextDocNo } from "@/lib/enterprise-tx";
import { sendLineNotification } from "@/lib/line-client";
import { useClinic } from "@/contexts/clinic-context";
import { formatThaiDate, getBangkokStartOfDayIso, getBangkokTodayIso } from "@/lib/utils";
import type {
  Appointment,
  AppointmentQueueType,
  OnlineBooking,
  Owner,
  Pet,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PetSearchPicker } from "@/components/ui/pet-search-picker";

interface AppointmentWithRel extends Appointment {
  pets?: Pick<Pet, "id" | "hn_code" | "name" | "status"> | null;
  owners?: Pick<Owner, "id" | "full_name" | "phone" | "line_user_id"> | null;
}

interface PetOption extends Pet {
  owners?: Pick<Owner, "id" | "full_name" | "phone"> | null;
}

const QUEUE_TYPE_LABEL: Record<AppointmentQueueType, string> = {
  medical: "ตรวจรักษา",
  vaccine: "วัคซีน",
  grooming: "อาบน้ำ-ตัดขน",
  boarding: "ฝากเลี้ยง",
};

const STATUS_LABEL: Record<string, string> = {
  scheduled: "นัดหมาย",
  confirmed: "ยืนยันแล้ว",
  arrived: "มาถึงแล้ว",
  completed: "เสร็จสิ้น",
  no_show: "ไม่มา",
  cancelled: "ยกเลิก",
};

export function AppointmentsView() {
  const configured = isSupabaseConfigured();
  const { settings, activeBranchId, currentStaff, refreshQueueCounts } = useClinic();
  const [appointments, setAppointments] = useState<AppointmentWithRel[]>([]);
  const [onlineBookings, setOnlineBookings] = useState<OnlineBooking[]>([]);
  const [pets, setPets] = useState<PetOption[]>([]);
  const [loading, setLoading] = useState<boolean>(configured);
  const [viewMode, setViewMode] = useState<"monthly" | "daily" | "online">("monthly");
  const todayIso = useMemo(() => getBangkokTodayIso(), []);
  const [selectedDate, setSelectedDate] = useState(() => getBangkokTodayIso());
  const [printSlip, setPrintSlip] = useState<AppointmentWithRel | null>(null);
  const [notifyingId, setNotifyingId] = useState<string | null>(null);

  // Add modal
  const [addOpen, setAddOpen] = useState(false);
  const [petId, setPetId] = useState("");
  const [apptDate, setApptDate] = useState(() => getBangkokTodayIso());
  const [apptTime, setApptTime] = useState("10:00");
  const [queueType, setQueueType] = useState<AppointmentQueueType>("medical");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  // Reschedule online booking modal
  const [rescheduleTarget, setRescheduleTarget] = useState<OnlineBooking | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("10:00");
  const [rescheduleNote, setRescheduleNote] = useState("");
  const [rescheduling, setRescheduling] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);
    let apptQ = supabase
      .from("appointments")
      .select(
        `
        *,
        pets:pet_id (id, hn_code, name, status),
        owners:owner_id (id, full_name, phone, line_user_id)
      `
      )
      .order("appointment_date", { ascending: true })
      .order("appointment_time", { ascending: true });
    let bookQ = supabase
      .from("online_bookings")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (activeBranchId !== "all") {
      apptQ = apptQ.eq("branch_id", activeBranchId);
      bookQ = bookQ.eq("branch_id", activeBranchId);
    }

    const [apptRes, petRes, bookRes] = await Promise.all([
      apptQ,
      supabase
        .from("pets")
        .select("*, owners:owner_id (id, full_name, phone)")
        .eq("status", "active")
        .order("name", { ascending: true }),
      bookQ,
    ]);

    if (!apptRes.error) {
      setAppointments((apptRes.data ?? []) as AppointmentWithRel[]);
    }
    if (!petRes.error) setPets((petRes.data ?? []) as PetOption[]);
    if (!bookRes.error) setOnlineBookings((bookRes.data ?? []) as OnlineBooking[]);
    if (!silent) setLoading(false);
  }, [activeBranchId]);

  useEffect(() => {
    void loadData(false);

    // Silent polling fallback (8s) + instant refresh on tab focus/visibility
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadData(true);
      }
    }, 8000);

    const onVisibleOrFocus = () => {
      if (document.visibilityState === "visible") {
        void loadData(true);
      }
    };
    window.addEventListener("focus", onVisibleOrFocus);
    document.addEventListener("visibilitychange", onVisibleOrFocus);

    // Supabase Realtime subscription for instant online booking & appointment sync
    const supabase = getSupabaseClient();
    const channel =
      supabase && typeof supabase.channel === "function"
        ? supabase
            .channel("zervy-appointments-live")
            .on(
              "postgres_changes",
              { event: "INSERT", schema: "public", table: "online_bookings" },
              () => {
                void loadData(true);
                void refreshQueueCounts();
                toast.info("มีคำขอจองคิวออนไลน์ใหม่เข้ามา");
              }
            )
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "online_bookings" },
              () => {
                void loadData(true);
                void refreshQueueCounts();
              }
            )
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "appointments" },
              () => {
                void loadData(true);
                void refreshQueueCounts();
              }
            )
            .subscribe()
        : null;

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisibleOrFocus);
      document.removeEventListener("visibilitychange", onVisibleOrFocus);
      if (channel && supabase && typeof supabase.removeChannel === "function") {
        void supabase.removeChannel(channel);
      }
    };
  }, [loadData, refreshQueueCounts]);

  const dailyAppointments = useMemo(
    () => appointments.filter((a) => a.appointment_date === selectedDate),
    [appointments, selectedDate]
  );

  const calendarMeta = useMemo(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    const firstDow = new Date(y, m - 1, 1).getDay(); // 0 = Sun
    const total = new Date(y, m, 0).getDate();
    const monthLabel = new Intl.DateTimeFormat("th-TH", {
      month: "long",
      year: "numeric",
    }).format(new Date(y, m - 1, 1));

    const days = Array.from({ length: total }, (_, idx) => {
      const day = String(idx + 1).padStart(2, "0");
      const iso = `${y}-${String(m).padStart(2, "0")}-${day}`;
      const items = appointments.filter((a) => a.appointment_date === iso);
      return { iso, day: idx + 1, items };
    });

    return { y, m, firstDow, monthLabel, days };
  }, [selectedDate, appointments]);

  function shiftMonth(delta: number) {
    const [y, m] = selectedDate.split("-").map(Number);
    const next = new Date(y, m - 1 + delta, 1);
    const ny = next.getFullYear();
    const nm = String(next.getMonth() + 1).padStart(2, "0");
    setSelectedDate(`${ny}-${nm}-01`);
  }

  async function handleAddAppointment(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const pet = pets.find((p) => p.id === petId);
    if (!supabase || !pet) return;

    setSaving(true);
    try {
      const targetBranchId =
        activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId;
      const { error } = await supabase.from("appointments").insert({
        branch_id: targetBranchId,
        pet_id: pet.id,
        owner_id: pet.owner_id,
        appointment_date: apptDate,
        appointment_time: apptTime || null,
        queue_type: queueType,
        reason: reason.trim() || null,
        status: "scheduled",
      });
      if (error) throw new Error(error.message);
      toast.success("บันทึกนัดหมายแล้ว");
      setAddOpen(false);
      setReason("");
      await Promise.all([loadData(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกนัดหมายไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendLineReminder(appt: AppointmentWithRel) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    if (appt.pets?.status === "deceased") {
      toast.error("สัตว์เลี้ยงมีสถานะเสียชีวิต ระบบระงับการแจ้งเตือน LINE แล้ว");
      return;
    }

    setNotifyingId(appt.id);
    const msg = `แจ้งเตือนนัดหมาย ${settings.clinic_name || "Zervy Vet"}: น้อง ${appt.pets?.name ?? ""} วันที่ ${formatThaiDate(appt.appointment_date)} เวลา ${appt.appointment_time?.slice(0, 5) || "-"} น. (${QUEUE_TYPE_LABEL[appt.queue_type]})`;

    const res = await sendLineNotification({
      lineUserId: appt.owners?.line_user_id,
      recipientLabel: `${appt.owners?.full_name ?? ""} (${appt.owners?.phone ?? ""})`,
      message: msg,
      refType: "appointment",
      refId: appt.id,
    });

    if (res.ok) {
      await supabase
        .from("appointments")
        .update({ reminder_sent: true })
        .eq("id", appt.id);
      toast.success(
        res.status === "sent"
          ? "ส่งแจ้งเตือน LINE สำเร็จ"
          : res.note || "บันทึกการแจ้งเตือนแล้ว"
      );
      await loadData();
    } else {
      toast.error(res.note || "ส่งแจ้งเตือน LINE ไม่สำเร็จ");
    }
    setNotifyingId(null);
  }

  async function handleApproveOnlineBooking(booking: OnlineBooking) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      // Find existing owner by phone or create new
      let ownerId: string;
      const { data: existOwner } = await supabase
        .from("owners")
        .select("id")
        .eq("phone", booking.phone)
        .maybeSingle();

      if (existOwner?.id) {
        ownerId = existOwner.id;
      } else {
        const memCode = await nextDocNo(supabase, { prefix: "MEM", pad: 4 });
        const { data: newOwner, error: oErr } = await supabase
          .from("owners")
          .insert({
            member_code: memCode,
            full_name: booking.owner_name,
            phone: booking.phone,
            line_id: booking.line_id,
            member_tier: "standard",
            discount_percent: 0,
            deposit_balance: 0,
          })
          .select("id")
          .single();
        if (oErr) throw new Error(oErr.message);
        ownerId = newOwner.id;
      }

      // Find or create pet
      let petIdToUse: string;
      const { data: existPet } = await supabase
        .from("pets")
        .select("id")
        .eq("owner_id", ownerId)
        .eq("name", booking.pet_name)
        .maybeSingle();

      if (existPet?.id) {
        petIdToUse = existPet.id;
      } else {
        const hnCode = await nextDocNo(supabase, { prefix: "HN", pad: 4 });
        const { data: newPet, error: pErr } = await supabase
          .from("pets")
          .insert({
            owner_id: ownerId,
            hn_code: hnCode,
            name: booking.pet_name,
            species: booking.species,
            status: "active",
          })
          .select("id")
          .single();
        if (pErr) throw new Error(pErr.message);
        petIdToUse = newPet.id;
      }

      await supabase.from("appointments").insert({
        branch_id:
          booking.branch_id ??
          (activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId),
        pet_id: petIdToUse,
        owner_id: ownerId,
        appointment_date: booking.preferred_date,
        appointment_time: booking.preferred_time || null,
        queue_type: booking.service_type,
        reason: booking.symptoms || "จองคิวออนไลน์",
        status: "confirmed",
      });

      await supabase
        .from("online_bookings")
        .update({ status: "approved" })
        .eq("id", booking.id);

      toast.success(`อนุมัติคิวออนไลน์ของ ${booking.pet_name} แล้ว`);
      await Promise.all([loadData(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อนุมัติคิวไม่สำเร็จ");
    }
  }

  function openRescheduleModal(booking: OnlineBooking) {
    setRescheduleTarget(booking);
    setRescheduleDate(booking.preferred_date);
    setRescheduleTime(booking.preferred_time?.slice(0, 5) || "10:00");
    setRescheduleNote("");
  }

  async function handleConfirmReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setRescheduling(true);
    try {
      const updatedSymptoms = [
        rescheduleTarget.symptoms,
        rescheduleNote.trim() ? `[เลื่อนคิว/Rescheduled: ${rescheduleNote.trim()}]` : "[เลื่อนคิวโดยคลินิก / Rescheduled]",
      ]
        .filter(Boolean)
        .join(" · ");

      const updatedBooking: OnlineBooking = {
        ...rescheduleTarget,
        preferred_date: rescheduleDate,
        preferred_time: rescheduleTime,
        symptoms: updatedSymptoms,
      };

      await supabase
        .from("online_bookings")
        .update({
          preferred_date: rescheduleDate,
          preferred_time: rescheduleTime,
          symptoms: updatedSymptoms,
        })
        .eq("id", rescheduleTarget.id);

      await handleApproveOnlineBooking(updatedBooking);
      setRescheduleTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เลื่อนคิวไม่สำเร็จ");
    } finally {
      setRescheduling(false);
    }
  }

  async function handleRejectOnlineBooking(booking: OnlineBooking) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from("online_bookings")
      .update({ status: "rejected" })
      .eq("id", booking.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`ยกเลิกคำขอจองของ ${booking.pet_name} แล้ว`);
    await Promise.all([loadData(), refreshQueueCounts()]);
  }

  async function handleCopyBookingMessage(
    booking: OnlineBooking,
    lang: "th" | "en"
  ) {
    const clinicName = settings.clinic_name || "Zervy Vet";
    const statusUrl =
      typeof window !== "undefined" ? `${window.location.origin}/book` : "/book";
    const timeStr = booking.preferred_time?.slice(0, 5) || "-";
    const svcTh = QUEUE_TYPE_LABEL[booking.service_type];
    const svcEnMap: Record<AppointmentQueueType, string> = {
      medical: "Medical Checkup (OPD)",
      vaccine: "Vaccination",
      grooming: "Grooming & Spa",
      boarding: "Pet Boarding",
    };

    const text =
      lang === "th"
        ? `ยืนยันนัดหมายจาก ${clinicName}\nสัตว์เลี้ยง: ${booking.pet_name}\nบริการ: ${svcTh}\nวันที่: ${formatThaiDate(booking.preferred_date)} เวลา ${timeStr} น.\nตรวจสอบสถานะคิวได้ที่: ${statusUrl}`
        : `Appointment Confirmation - ${clinicName}\nPet: ${booking.pet_name}\nService: ${svcEnMap[booking.service_type]}\nDate & Time: ${booking.preferred_date} at ${timeStr}\nCheck booking status: ${statusUrl}`;

    try {
      await navigator.clipboard.writeText(text);
      toast.success(
        lang === "th"
          ? "คัดลอกข้อความแจ้งลูกค้า (ภาษาไทย) แล้ว"
          : "Copied English confirmation message"
      );
    } catch {
      toast.error("ไม่สามารถคัดลอกข้อความได้");
    }
  }

  async function handleArrived(appt: AppointmentWithRel) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      await supabase
        .from("appointments")
        .update({ status: "arrived" })
        .eq("id", appt.id);

      const yyyymmdd = getBangkokTodayIso().replace(/-/g, "");
      const startOfDay = getBangkokStartOfDayIso();

      const targetBranchId =
        appt.branch_id ??
        (activeBranchId === "all" ? (currentStaff.branch_id ?? null) : activeBranchId);

      if (appt.queue_type === "grooming") {
        const { count } = await supabase
          .from("grooming_orders")
          .select("id", { count: "exact", head: true })
          .gte("created_at", startOfDay);

        const queueNo = `G-${String((count ?? 0) + 1).padStart(3, "0")}`;
        await supabase.from("grooming_orders").insert({
          branch_id: targetBranchId,
          queue_no: queueNo,
          pet_id: appt.pet_id,
          owner_id: appt.owner_id,
          service_details: appt.reason || "อาบน้ำ-ตัดขน",
          status: "waiting",
        });
        toast.success(`ส่งเข้าคิวอาบน้ำ-ตัดขน (${queueNo}) แล้ว`);
      } else {
        const visitNo = await nextDocNo(supabase, {
          prefix: "VN",
          dateKey: yyyymmdd,
          pad: 3,
        });
        await supabase.from("visits").insert({
          branch_id: targetBranchId,
          visit_no: visitNo,
          pet_id: appt.pet_id,
          owner_id: appt.owner_id,
          visit_type: appt.queue_type === "vaccine" ? "vaccination" : "opd",
          chief_complaint: appt.reason || null,
          status: "waiting",
        });
        toast.success(`ส่งเข้าคิว OPD (${visitNo}) แล้ว`);
      }

      await Promise.all([loadData(), refreshQueueCounts()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งเข้าคิวไม่สำเร็จ");
    }
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex flex-wrap rounded-[45px] border border-[#E5E5E5] bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode("monthly")}
              className={`min-h-[40px] rounded-[45px] px-4 text-sm font-semibold ${
                viewMode === "monthly" ? "bg-[#0F766E] text-white" : "text-[#535862]"
              }`}
            >
              ปฏิทิน
            </button>
            <button
              type="button"
              onClick={() => setViewMode("daily")}
              className={`min-h-[40px] rounded-[45px] px-4 text-sm font-semibold ${
                viewMode === "daily" ? "bg-[#0F766E] text-white" : "text-[#535862]"
              }`}
            >
              รายการรายวัน
            </button>
            <button
              type="button"
              onClick={() => setViewMode("online")}
              className={`min-h-[40px] rounded-[45px] px-4 text-sm font-semibold ${
                viewMode === "online" ? "bg-[#0F766E] text-white" : "text-[#535862]"
              }`}
            >
              จองออนไลน์ ({onlineBookings.length})
            </button>
          </div>
          {viewMode !== "online" && (
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-auto"
            />
          )}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/book"
            target="_blank"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[45px] border border-[#0F766E] bg-white px-4 text-xs font-semibold text-[#0F766E] hover:bg-[#F6F9FA]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            หน้าจองออนไลน์
          </Link>
          <Button type="button" onClick={() => setAddOpen(true)} disabled={!configured}>
            <Plus className="h-4 w-4" />
            สร้างนัดหมาย
          </Button>
        </div>
      </div>

      {!configured && (
        <div
          role="status"
          className="no-print flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>ยังไม่ได้เชื่อมต่อฐานข้อมูล</span>
        </div>
      )}

      {/* Online Bookings Queue */}
      {viewMode === "online" && (
        <Card className="no-print">
          <CardHeader>
            <h2 className="text-sm font-bold text-[#042130]">
              คำขอจองคิวออนไลน์รออนุมัติ ({onlineBookings.length})
            </h2>
          </CardHeader>
          <CardBody>
            {onlineBookings.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">
                ไม่มีคำขอจองคิวออนไลน์ที่รออนุมัติ
              </p>
            ) : (
              <div className="divide-y divide-[#E5E5E5]">
                {onlineBookings.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#042130]">
                        {b.pet_name} ({b.species}) · เจ้าของ {b.owner_name} ({b.phone})
                      </p>
                      <p className="text-xs text-[#535862]">
                        {formatThaiDate(b.preferred_date)} {b.preferred_time || ""} ·{" "}
                        {QUEUE_TYPE_LABEL[b.service_type]}
                        {b.symptoms ? ` · ${b.symptoms}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopyBookingMessage(b, "th")}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        แจ้ง TH
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopyBookingMessage(b, "en")}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        แจ้ง EN
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openRescheduleModal(b)}
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        เลื่อนคิว
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRejectOnlineBooking(b)}
                      >
                        <XCircle className="h-3.5 w-3.5 text-[#B42318]" />
                        ยกเลิก
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleApproveOnlineBooking(b)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        อนุมัติลงตารางนัด
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {viewMode === "monthly" && (
        <Card className="no-print">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#0D9488]" />
              <h2 className="text-sm font-bold text-[#042130]">
                ปฏิทินนัดหมาย · {calendarMeta.monthLabel}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="เดือนก่อนหน้า"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white text-[#535862] hover:bg-[#F6F9FA]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayIso)}
                className="h-8 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#042130] hover:bg-[#F6F9FA]"
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="เดือนถัดไป"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white text-[#535862] hover:bg-[#F6F9FA]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </CardHeader>
          <CardBody>
            <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#535862]">
              {["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."].map((w, idx) => (
                <div
                  key={w}
                  className={`py-1 ${idx === 0 || idx === 6 ? "text-[#B42318]" : ""}`}
                >
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: calendarMeta.firstDow }).map((_, idx) => (
                <div
                  key={`blank-${idx}`}
                  className="min-h-[82px] rounded-lg border border-transparent bg-[#F8FAFC]/60"
                />
              ))}
              {calendarMeta.days.map((d) => {
                const isSelected = d.iso === selectedDate;
                const isToday = d.iso === todayIso;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => {
                      setSelectedDate(d.iso);
                      setApptDate(d.iso);
                    }}
                    className={`flex min-h-[76px] min-w-0 flex-col items-stretch overflow-hidden rounded-lg border p-1 text-left transition-colors sm:min-h-[82px] sm:p-1.5 ${
                      isSelected
                        ? "border-[#0D9488] bg-[#F0FDFA] ring-1 ring-[#0D9488]"
                        : "border-[#E5E5E5] bg-white hover:bg-[#F6F9FA]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                          isToday
                            ? "bg-[#0D9488] text-white"
                            : isSelected
                            ? "text-[#0F766E]"
                            : "text-[#042130]"
                        }`}
                      >
                        {d.day}
                      </span>
                      {d.items.length > 0 && (
                        <span className="rounded-full bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {d.items.length}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 space-y-0.5 overflow-hidden">
                      {d.items.slice(0, 2).map((item) => (
                        <div
                          key={item.id}
                          className={`truncate rounded px-1 py-0.5 text-[10px] font-medium ${
                            item.queue_type === "grooming"
                              ? "bg-[#FEF3C7] text-[#92400E]"
                              : item.queue_type === "boarding"
                              ? "bg-[#E2E8F0] text-[#042130]"
                              : "bg-[#CCFBF1] text-[#0F766E]"
                          }`}
                        >
                          {item.appointment_time?.slice(0, 5) || ""} {item.pets?.name ?? "-"}
                        </div>
                      ))}
                      {d.items.length > 2 && (
                        <div className="px-1 text-[10px] font-semibold text-[#535862]">
                          +{d.items.length - 2} รายการ
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      {(viewMode === "daily" || viewMode === "monthly") && (
        <Card className="no-print">
          <CardHeader>
            <h2 className="text-sm font-bold text-[#042130]">
              นัดหมายวันที่ {formatThaiDate(selectedDate)} ({dailyAppointments.length})
            </h2>
          </CardHeader>
          <CardBody>
            {loading ? (
              <p className="py-6 text-center text-xs text-[#666666]">กำลังโหลด...</p>
            ) : dailyAppointments.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#666666]">
                ไม่มีนัดหมายในวันนี้
              </p>
            ) : (
              <div className="divide-y divide-[#E5E5E5]">
                {dailyAppointments.map((a) => {
                  const isDeceased = a.pets?.status === "deceased";
                  return (
                  <div
                    key={a.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 ${
                      isDeceased ? "opacity-65" : ""
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0F766E]">
                          {a.appointment_time?.slice(0, 5) || "ไม่ระบุเวลา"}
                        </span>
                        <span className="text-sm font-bold text-[#042130]">
                          {a.pets?.name ?? "-"} ({a.pets?.hn_code ?? "-"})
                        </span>
                        {isDeceased && <Badge tone="neutral">เสียชีวิต · หยุดเตือน</Badge>}
                        <Badge tone="neutral">
                          {QUEUE_TYPE_LABEL[a.queue_type]}
                        </Badge>
                        <Badge tone={a.status === "arrived" ? "brand" : "neutral"}>
                          {STATUS_LABEL[a.status] ?? a.status}
                        </Badge>
                        {a.reminder_sent && <Badge tone="brand">แจ้ง LINE แล้ว</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-[#535862]">
                        {a.owners?.full_name ?? "-"} ({a.owners?.phone ?? "-"})
                        {a.reason ? ` · ${a.reason}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isDeceased && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={notifyingId === a.id || a.status === "cancelled"}
                          onClick={() => void handleSendLineReminder(a)}
                        >
                          <Bell className="h-3.5 w-3.5" />
                          {notifyingId === a.id ? "กำลังส่ง..." : "เตือน LINE"}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPrintSlip(a);
                          setTimeout(() => window.print(), 60);
                        }}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        ใบนัด 80mm
                      </Button>
                      {!isDeceased &&
                        a.status !== "arrived" &&
                        a.status !== "completed" &&
                        a.status !== "cancelled" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleArrived(a)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            มาถึงแล้ว
                          </Button>
                        )}
                    </div>
                  </div>
                );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Modal: Reschedule Online Booking */}
      {rescheduleTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#042130]">
                  เลื่อนวัน-เวลาคิวออนไลน์
                </h3>
                <p className="text-xs text-[#535862]">
                  {rescheduleTarget.pet_name} · {rescheduleTarget.owner_name} ({rescheduleTarget.phone})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmReschedule} className="space-y-4 p-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#042130]">
                    วันที่ใหม่ *
                  </label>
                  <Input
                    type="date"
                    required
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#042130]">
                    เวลาใหม่ *
                  </label>
                  <Input
                    type="time"
                    required
                    value={rescheduleTime}
                    onChange={(e) => setRescheduleTime(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#042130]">
                  หมายเหตุถึงลูกค้า (แสดงในหน้าเช็คสถานะคิว)
                </label>
                <Input
                  value={rescheduleNote}
                  onChange={(e) => setRescheduleNote(e.target.value)}
                  placeholder="เช่น ขยับเป็น 15:00 น. / Moved to 15:00 per doctor schedule"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRescheduleTarget(null)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={rescheduling}>
                  {rescheduling ? "กำลังบันทึก..." : "ยืนยันเลื่อนและอนุมัติคิว"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Appointment */}
      {addOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <h3 className="text-base font-bold text-[#042130]">สร้างนัดหมายใหม่</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddAppointment} className="space-y-4 p-6">
              <PetSearchPicker
                pets={pets}
                value={petId}
                onChange={setPetId}
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">วันที่ *</label>
                  <Input
                    required
                    type="date"
                    value={apptDate}
                    onChange={(e) => setApptDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">เวลา</label>
                  <Input
                    type="time"
                    value={apptTime}
                    onChange={(e) => setApptTime(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">ประเภทคิว</label>
                <select
                  value={queueType}
                  onChange={(e) =>
                    setQueueType(e.target.value as AppointmentQueueType)
                  }
                  className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                >
                  <option value="medical">ตรวจรักษา (OPD)</option>
                  <option value="vaccine">ฉีดวัคซีน</option>
                  <option value="grooming">อาบน้ำ-ตัดขน</option>
                  <option value="boarding">ฝากเลี้ยง</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">รายละเอียด</label>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="เช่น ฉีดวัคซีนรวม, ตัดไหม"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddOpen(false)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "กำลังบันทึก..." : "บันทึก"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable 80mm Appointment Slip */}
      {printSlip && (
        <div className="hidden print:block">
          <div className="w-[80mm] bg-white p-3 text-xs text-black">
            <div className="border-b border-black pb-2 text-center">
              {settings.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={settings.logo_url}
                  alt={settings.clinic_name}
                  className="mx-auto mb-1 max-h-10 max-w-[120px] object-contain"
                />
              )}
              <p className="text-sm font-bold">{settings.clinic_name} · ใบนัดหมาย</p>
            </div>
            <div className="my-2 space-y-1">
              <p>
                <strong>วันที่:</strong> {formatThaiDate(printSlip.appointment_date)}{" "}
                {printSlip.appointment_time?.slice(0, 5) || ""}
              </p>
              <p>
                <strong>สัตว์เลี้ยง:</strong> {printSlip.pets?.name} (
                {printSlip.pets?.hn_code})
              </p>
              <p>
                <strong>เจ้าของ:</strong> {printSlip.owners?.full_name}
              </p>
              <p>
                <strong>ประเภท:</strong> {QUEUE_TYPE_LABEL[printSlip.queue_type]}
              </p>
              {printSlip.reason && (
                <p>
                  <strong>หมายเหตุ:</strong> {printSlip.reason}
                </p>
              )}
            </div>
            <p className="border-t border-black pt-1 text-center text-[10px]">
              กรุณามาก่อนเวลานัด 10 นาที
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
