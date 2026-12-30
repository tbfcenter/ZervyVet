"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Calendar,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Globe,
  Home,
  MapPin,
  PawPrint,
  Phone,
  RefreshCw,
  Scissors,
  Search,
  Stethoscope,
  Syringe,
  User,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  getSupabaseClient,
  isRealSupabaseConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase";
import { fetchPublicClinicBrand } from "@/lib/public-brand";
import { LegalLinks } from "@/components/legal/legal-footer";
import { formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type {
  AppointmentQueueType,
  Branch,
  ClinicSettings,
  OnlineBooking,
  PetSpecies,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Lang = "th" | "en";

const SERVICE_OPTIONS: Array<{
  value: AppointmentQueueType;
  label: { th: string; en: string };
  desc: { th: string; en: string };
  capacity: number;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: "medical",
    label: { th: "ตรวจรักษา (OPD)", en: "Medical Checkup (OPD)" },
    desc: {
      th: "ตรวจสุขภาพ ป่วย ซึม ตรวจเลือด",
      en: "General exam, illness, blood test",
    },
    capacity: 2,
    icon: Stethoscope,
  },
  {
    value: "vaccine",
    label: { th: "ฉีดวัคซีน", en: "Vaccination" },
    desc: {
      th: "วัคซีนประจำปี ถ่ายพยาธิ เห็บหมัด",
      en: "Annual shots, deworming, tick & flea",
    },
    capacity: 3,
    icon: Syringe,
  },
  {
    value: "grooming",
    label: { th: "อาบน้ำ-ตัดขน", en: "Grooming & Spa" },
    desc: {
      th: "อาบน้ำ เป่าขน ตัดแต่งทรง สปา",
      en: "Bath, blow-dry, haircut & spa",
    },
    capacity: 2,
    icon: Scissors,
  },
  {
    value: "boarding",
    label: { th: "ฝากเลี้ยง", en: "Pet Hotel / Boarding" },
    desc: {
      th: "ห้องพักสุนัข คอนโดแมว ดูแลรายวัน",
      en: "Dog suite, cat condo, daily care",
    },
    capacity: 5,
    icon: Home,
  },
];

const SPECIES_OPTIONS: Array<{
  value: PetSpecies;
  label: { th: string; en: string };
}> = [
  { value: "dog", label: { th: "สุนัข", en: "Dog" } },
  { value: "cat", label: { th: "แมว", en: "Cat" } },
  { value: "exotic", label: { th: "สัตว์พิเศษ", en: "Exotic" } },
  { value: "other", label: { th: "อื่นๆ", en: "Other" } },
];

const TIME_SLOTS = ["09:00", "10:00", "11:00", "13:30", "15:00", "16:30", "18:00"];
const BOOK_PROFILE_KEY = "zervy_vet_book_customer_v1";
const BOOK_LANG_KEY = "zervy_vet_book_lang_v1";

function formatBookingDate(iso: string, lang: Lang): string {
  if (!iso) return "-";
  if (lang === "th") return formatThaiDate(iso);
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3) return iso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

function getBangkokCurrentMinutes(): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const hh = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const mm = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hh * 60 + mm;
}

function slotToMinutes(slot: string): number {
  const [h, m] = slot.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export default function PublicBookingPage() {
  const configured = isSupabaseConfigured();
  const todayIso = getBangkokTodayIso();

  const [lang, setLang] = useState<Lang>("th");
  const [activeTab, setActiveTab] = useState<"book" | "status">("book");

  const [clinic, setClinic] = useState<
    Pick<ClinicSettings, "clinic_name" | "phone" | "address" | "logo_url">
  >({
    clinic_name: "Zervy Vet",
    phone: null,
    address: null,
    logo_url: null,
  });
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<string>("");

  const [serviceType, setServiceType] = useState<AppointmentQueueType>("medical");
  const [preferredDate, setPreferredDate] = useState(todayIso);
  const [preferredTime, setPreferredTime] = useState("10:00");
  const [species, setSpecies] = useState<PetSpecies>("dog");
  const [petName, setPetName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [lineId, setLineId] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [websiteHp, setWebsiteHp] = useState("");
  const [pdpaAccepted, setPdpaAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  // Real-time slot counts: { "10:00": 1, ... }
  const [slotCounts, setSlotCounts] = useState<Record<string, number>>({});
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Status tracker
  const [statusPhone, setStatusPhone] = useState("");
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusChecked, setStatusChecked] = useState(false);
  const [statusResults, setStatusResults] = useState<OnlineBooking[]>([]);

  // Initialize language & remembered profile
  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedLang = window.localStorage.getItem(BOOK_LANG_KEY);
    if (savedLang === "th" || savedLang === "en") {
      setLang(savedLang);
    } else if (
      typeof navigator !== "undefined" &&
      navigator.language &&
      !navigator.language.toLowerCase().startsWith("th")
    ) {
      setLang("en");
    }

    try {
      const raw = window.localStorage.getItem(BOOK_PROFILE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        ownerName?: string;
        phone?: string;
        lineId?: string;
        petName?: string;
        species?: PetSpecies;
      };
      if (saved.ownerName) setOwnerName(saved.ownerName);
      if (saved.phone) {
        setPhone(saved.phone);
        setStatusPhone(saved.phone);
      }
      if (saved.lineId) setLineId(saved.lineId);
      if (saved.petName) setPetName(saved.petName);
      if (saved.species) setSpecies(saved.species);
    } catch {
      // Ignore malformed local storage
    }
  }, []);

  function switchLang(next: Lang) {
    setLang(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(BOOK_LANG_KEY, next);
    }
  }

  // Load clinic info & branches
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    void (async () => {
      const [brand, brRes] = await Promise.all([
        fetchPublicClinicBrand(supabase),
        supabase
          .from("branches")
          .select("*")
          .eq("is_active", true)
          .order("code", { ascending: true }),
      ]);

      setClinic(brand);

      if (!brRes.error && brRes.data) {
        const list = brRes.data as Branch[];
        setBranches(list);
        if (list.length > 0) setBranchId(list[0].id);
      }
    })();
  }, []);

  // Load real-time slot occupancy whenever date / service / branch changes
  const loadSlotAvailability = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !preferredDate) return;

    setLoadingSlots(true);
    try {
      // Count pending online_bookings + non-cancelled appointments (approved bookings live in appointments)
      let pendingQ = supabase
        .from("online_bookings")
        .select("preferred_time")
        .eq("preferred_date", preferredDate)
        .eq("service_type", serviceType)
        .eq("status", "pending");

      let apptQ = supabase
        .from("appointments")
        .select("appointment_time")
        .eq("appointment_date", preferredDate)
        .eq("queue_type", serviceType)
        .neq("status", "cancelled");

      if (branchId) {
        pendingQ = pendingQ.eq("branch_id", branchId);
        apptQ = apptQ.eq("branch_id", branchId);
      }

      const [pendingRes, apptRes] = await Promise.all([pendingQ, apptQ]);
      const counts: Record<string, number> = {};

      for (const row of (pendingRes.data ?? []) as Array<{
        preferred_time: string | null;
      }>) {
        const t = row.preferred_time?.slice(0, 5);
        if (t) counts[t] = (counts[t] ?? 0) + 1;
      }
      for (const row of (apptRes.data ?? []) as Array<{
        appointment_time: string | null;
      }>) {
        const t = row.appointment_time?.slice(0, 5);
        if (t) counts[t] = (counts[t] ?? 0) + 1;
      }

      setSlotCounts(counts);
    } finally {
      setLoadingSlots(false);
    }
  }, [branchId, preferredDate, serviceType]);

  useEffect(() => {
    void loadSlotAvailability();
  }, [loadSlotAvailability]);

  const selectedService =
    SERVICE_OPTIONS.find((s) => s.value === serviceType) ?? SERVICE_OPTIONS[0];
  const selectedBranch = branches.find((b) => b.id === branchId) ?? null;
  const selectedSpeciesLabel =
    SPECIES_OPTIONS.find((s) => s.value === species)?.label[lang] ?? species;

  const slotStates = useMemo(() => {
    const nowMinutes = getBangkokCurrentMinutes();
    const isToday = preferredDate === todayIso;
    const cap = selectedService.capacity;

    return TIME_SLOTS.map((slot) => {
      const booked = slotCounts[slot] ?? 0;
      const remaining = Math.max(0, cap - booked);
      const passed = isToday && slotToMinutes(slot) <= nowMinutes;
      const disabled = passed || remaining === 0;
      return { slot, booked, remaining, passed, disabled };
    });
  }, [preferredDate, todayIso, selectedService.capacity, slotCounts]);

  // Auto-select first available slot if current selection is disabled
  useEffect(() => {
    const current = slotStates.find((s) => s.slot === preferredTime);
    if (!current || current.disabled) {
      const firstOpen = slotStates.find((s) => !s.disabled);
      setPreferredTime(firstOpen ? firstOpen.slot : "");
    }
  }, [slotStates, preferredTime]);

  const handleCheckStatus = useCallback(
    async (phoneInput?: string) => {
      const targetPhone = (phoneInput ?? statusPhone).trim();
      if (!targetPhone) {
        toast.error(
          lang === "th"
            ? "กรุณากรอกเบอร์โทรศัพท์ที่ใช้จอง"
            : "Please enter the phone number used for booking"
        );
        return;
      }
      const supabase = getSupabaseClient();
      if (!supabase) return;

      setStatusLoading(true);
      try {
        const { data, error } = await supabase
          .from("online_bookings")
          .select("*")
          .eq("phone", targetPhone)
          .order("created_at", { ascending: false })
          .limit(10);

        if (error) throw new Error(error.message);
        setStatusResults((data ?? []) as OnlineBooking[]);
        setStatusChecked(true);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : lang === "th"
            ? "ไม่สามารถตรวจสอบสถานะได้"
            : "Failed to check booking status"
        );
      } finally {
        setStatusLoading(false);
      }
    },
    [lang, statusPhone]
  );

  // Auto-load status when switching to status tab if phone is already known
  useEffect(() => {
    if (activeTab === "status" && statusPhone.trim() && !statusChecked) {
      void handleCheckStatus(statusPhone);
    }
  }, [activeTab, statusPhone, statusChecked, handleCheckStatus]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ownerName.trim() || !phone.trim() || !petName.trim()) {
      toast.error(
        lang === "th"
          ? "กรุณากรอกชื่อสัตว์เลี้ยง ชื่อผู้ปกครอง และเบอร์โทรศัพท์"
          : "Please enter pet name, owner name, and phone number"
      );
      return;
    }
    if (!preferredTime) {
      toast.error(
        lang === "th"
          ? "ช่วงเวลาในวันที่เลือกเต็มแล้ว กรุณาเลือกวันอื่น"
          : "No available time slots on this date. Please select another date."
      );
      return;
    }
    if (!pdpaAccepted) {
      toast.error(
        lang === "th"
          ? "กรุณายอมรับนโยบายความเป็นส่วนตัวและข้อกำหนดการใช้งานก่อนส่งคำขอ"
          : "Please acknowledge our Privacy Policy and Terms before submitting."
      );
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      toast.error(
        lang === "th"
          ? "ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลคลินิก"
          : "Clinic database is not connected"
      );
      return;
    }

    setSubmitting(true);
    try {
      let refCode = "";
      if (isRealSupabaseConfigured()) {
        const res = await fetch("/api/public/book", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            branch_id: branchId || null,
            owner_name: ownerName.trim(),
            phone: phone.trim(),
            line_id: lineId.trim() || null,
            pet_name: petName.trim(),
            species,
            preferred_date: preferredDate,
            preferred_time: preferredTime || null,
            service_type: serviceType,
            symptoms: symptoms.trim() || null,
            website: websiteHp,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          refCode?: string;
          error?: string;
        } | null;
        if (!res.ok || !json?.ok) {
          throw new Error(json?.error || "ส่งคำขอจองคิวไม่สำเร็จ");
        }
        refCode = json.refCode || `BK-${Date.now().toString(16).slice(-6).toUpperCase()}`;
      } else {
        const { data, error } = await supabase
          .from("online_bookings")
          .insert({
            branch_id: branchId || null,
            owner_name: ownerName.trim(),
            phone: phone.trim(),
            line_id: lineId.trim() || null,
            pet_name: petName.trim(),
            species,
            preferred_date: preferredDate,
            preferred_time: preferredTime || null,
            service_type: serviceType,
            symptoms: symptoms.trim() || null,
            status: "pending",
          })
          .select("id")
          .single();

        if (error) throw new Error(error.message);

        refCode = `BK-${String(data?.id ?? Date.now())
          .replace(/-/g, "")
          .slice(0, 6)
          .toUpperCase()}`;
      }

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            BOOK_PROFILE_KEY,
            JSON.stringify({
              ownerName: ownerName.trim(),
              phone: phone.trim(),
              lineId: lineId.trim(),
              petName: petName.trim(),
              species,
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      }
      setStatusPhone(phone.trim());
      setStatusChecked(false);
      setSubmittedRef(refCode);
      void loadSlotAvailability();
      toast.success(
        lang === "th"
          ? "ส่งคำขอจองคิวเรียบร้อยแล้ว"
          : "Booking request submitted successfully"
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : lang === "th"
          ? "ส่งคำขอจองคิวไม่สำเร็จ"
          : "Failed to submit booking request"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F5F7] pb-12 text-[#1D1D1F]">
      {/* Branded Deep Navy Clinic Header */}
      <header className="bg-[#042130] text-white">
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {clinic.logo_url ? (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={clinic.logo_url}
                    alt={clinic.clinic_name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#042130]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/zervy-logo.jpg"
                    alt="Zervy Vet"
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div>
                <p className="text-base font-bold tracking-tight sm:text-lg">
                  {clinic.clinic_name}
                </p>
                {clinic.address && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-[#CBD5E1]">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#5EEAD4]" />
                    <span>{clinic.address}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Language Switcher (TH / EN) */}
              <div
                className="inline-flex items-center rounded-lg border border-white/20 bg-white/10 p-0.5 text-xs font-semibold"
                role="group"
                aria-label="Language"
              >
                <button
                  type="button"
                  onClick={() => switchLang("th")}
                  className={`rounded-md px-2.5 py-1.5 transition-colors ${
                    lang === "th"
                      ? "bg-white text-[#042130]"
                      : "text-white/80 hover:text-white"
                  }`}
                >
                  ไทย
                </button>
                <button
                  type="button"
                  onClick={() => switchLang("en")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 transition-colors ${
                    lang === "en"
                      ? "bg-white text-[#042130]"
                      : "text-white/80 hover:text-white"
                  }`}
                >
                  <Globe className="h-3 w-3" />
                  EN
                </button>
              </div>

              {clinic.phone && (
                <a
                  href={`tel:${clinic.phone.replace(/[^0-9+]/g, "")}`}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <Phone className="h-3.5 w-3.5 text-[#5EEAD4]" />
                  <span className="hidden sm:inline">{clinic.phone}</span>
                </a>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-white/10 pt-5">
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">
                {lang === "th"
                  ? "จองคิวออนไลน์ล่วงหน้า"
                  : "Online Appointment Booking"}
              </h1>
              <p className="mt-1 text-xs text-[#CBD5E1] sm:text-sm">
                {lang === "th"
                  ? "ตรวจสอบคิวว่างแบบเรียลไทม์ เลือกวันเวลา และติดตามสถานะการยืนยันได้ทันที"
                  : "Check real-time slot availability, book your visit, and track confirmation status."}
              </p>
            </div>

            {/* Mode Tabs */}
            <div className="inline-flex rounded-xl border border-white/15 bg-white/10 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab("book")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-colors ${
                  activeTab === "book"
                    ? "bg-[#0D9488] text-white"
                    : "text-white/80 hover:text-white"
                }`}
              >
                <CalendarCheck className="h-3.5 w-3.5" />
                {lang === "th" ? "จองคิวใหม่" : "Book Appointment"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("status")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-colors ${
                  activeTab === "status"
                    ? "bg-[#0D9488] text-white"
                    : "text-white/80 hover:text-white"
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                {lang === "th" ? "เช็คสถานะคิว" : "Check Status"}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto mt-6 max-w-4xl px-4 sm:px-6">
        {activeTab === "status" ? (
          /* Booking Status Tracker */
          <div className="sf-card mx-auto max-w-2xl rounded-2xl bg-white p-5 sm:p-7">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-[#042130]">
                {lang === "th"
                  ? "ตรวจสอบสถานะการจองคิว"
                  : "Check Your Booking Status"}
              </h2>
              <p className="mt-1 text-xs text-[#535862]">
                {lang === "th"
                  ? "กรอกเบอร์โทรศัพท์ที่ใช้จอง เพื่อดูสถานะการอนุมัติหรือเวลาที่คลินิกปรับเลื่อน"
                  : "Enter the phone number used for booking to see live approval or rescheduled times."}
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCheckStatus();
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <Input
                type="tel"
                value={statusPhone}
                onChange={(e) => setStatusPhone(e.target.value)}
                placeholder={
                  lang === "th"
                    ? "กรอกเบอร์โทรศัพท์ เช่น 081-234-5678"
                    : "Enter phone number e.g. 081-234-5678"
                }
                className="flex-1"
              />
              <Button type="submit" disabled={statusLoading}>
                <RefreshCw
                  className={`h-4 w-4 ${statusLoading ? "animate-spin" : ""}`}
                />
                {statusLoading
                  ? lang === "th"
                    ? "กำลังค้นหา..."
                    : "Searching..."
                  : lang === "th"
                  ? "ตรวจสอบสถานะ"
                  : "Check Status"}
              </Button>
            </form>

            {statusChecked && (
              <div className="mt-6 space-y-3">
                {statusResults.length === 0 ? (
                  <div className="rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-6 text-center">
                    <p className="text-sm font-semibold text-[#042130]">
                      {lang === "th"
                        ? "ไม่พบประวัติการจองสำหรับเบอร์นี้"
                        : "No bookings found for this phone number"}
                    </p>
                    <p className="mt-1 text-xs text-[#535862]">
                      {lang === "th"
                        ? "กรุณาตรวจสอบตัวเลขเบอร์โทรให้ตรงกับที่กรอกตอนจอง"
                        : "Please check that the phone number matches your booking."}
                    </p>
                  </div>
                ) : (
                  statusResults.map((item) => {
                    const svc = SERVICE_OPTIONS.find(
                      (s) => s.value === item.service_type
                    );
                    const br = branches.find((b) => b.id === item.branch_id);
                    const refCode = `BK-${item.id
                      .replace(/-/g, "")
                      .slice(0, 6)
                      .toUpperCase()}`;

                    const isRescheduled =
                      item.status === "approved" &&
                      Boolean(
                        item.symptoms?.includes("Rescheduled") ||
                          item.symptoms?.includes("เลื่อนคิว")
                      );

                    const statusBadge = isRescheduled
                      ? {
                          label:
                            lang === "th"
                              ? "เลื่อนคิวแล้ว · ยืนยันเวลาใหม่"
                              : "Rescheduled · Confirmed",
                          cls: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
                          icon: CalendarClock,
                        }
                      : item.status === "approved"
                      ? {
                          label:
                            lang === "th" ? "ยืนยันคิวแล้ว" : "Confirmed",
                          cls: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]",
                          icon: CheckCircle2,
                        }
                      : item.status === "rejected"
                      ? {
                          label:
                            lang === "th"
                              ? "ยกเลิก / ไม่สะดวกช่วงเวลานี้"
                              : "Cancelled",
                          cls: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
                          icon: XCircle,
                        }
                      : {
                          label:
                            lang === "th"
                              ? "รอคลินิกยืนยัน"
                              : "Pending Confirmation",
                          cls: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
                          icon: Clock,
                        };
                    const StatusIcon = statusBadge.icon;

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[#E5E5E5] bg-white p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1F5F9] pb-3">
                          <div>
                            <span className="font-mono text-xs font-semibold text-[#535862]">
                              #{refCode}
                            </span>
                            <p className="text-sm font-bold text-[#042130]">
                              {item.pet_name} ·{" "}
                              {svc?.label[lang] ?? item.service_type}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusBadge.cls}`}
                          >
                            <StatusIcon className="h-3.5 w-3.5" />
                            {statusBadge.label}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                          <div>
                            <p className="text-[#666666]">
                              {lang === "th" ? "วันที่นัด" : "Date"}
                            </p>
                            <p className="mt-0.5 font-semibold text-[#042130]">
                              {formatBookingDate(item.preferred_date, lang)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#666666]">
                              {lang === "th" ? "เวลา" : "Time"}
                            </p>
                            <p className="mt-0.5 font-semibold text-[#0F766E]">
                              {item.preferred_time
                                ? `${item.preferred_time.slice(0, 5)}${
                                    lang === "th" ? " น." : ""
                                  }`
                                : "-"}
                            </p>
                          </div>
                          {br && (
                            <div className="col-span-2 sm:col-span-1">
                              <p className="text-[#666666]">
                                {lang === "th" ? "สาขา" : "Branch"}
                              </p>
                              <p className="mt-0.5 font-semibold text-[#042130]">
                                {br.name}
                              </p>
                            </div>
                          )}
                        </div>

                        {item.symptoms && (
                          <p className="mt-3 rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs text-[#535862]">
                            <span className="font-semibold text-[#042130]">
                              {lang === "th" ? "หมายเหตุ: " : "Note: "}
                            </span>
                            {item.symptoms}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        ) : submittedRef ? (
          /* Booking Confirmation Receipt */
          <div className="sf-card mx-auto max-w-xl overflow-hidden rounded-2xl bg-white">
            <div className="border-b border-[#E5E5E5] bg-[#F8FAFC] px-6 py-7 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#0F766E] text-white">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <p className="mt-3 font-mono text-xs font-semibold text-[#0F766E]">
                #{submittedRef}
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#042130]">
                {lang === "th"
                  ? "ได้รับคำขอจองคิวเรียบร้อยแล้ว"
                  : "Booking Request Received"}
              </h2>
              <p className="mt-1 text-xs text-[#535862]">
                {lang === "th"
                  ? `เจ้าหน้าที่จะตรวจสอบตารางนัดและยืนยันคิวให้ผ่านเบอร์ ${phone} หรือเช็คสถานะได้ที่หน้านี้`
                  : `Our team will confirm your appointment via ${phone}. You can also track live status here.`}
              </p>
            </div>

            <div className="space-y-4 p-6">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-4 text-sm">
                <div>
                  <p className="text-[11px] text-[#666666]">
                    {lang === "th" ? "บริการที่เลือก" : "Service"}
                  </p>
                  <p className="font-bold text-[#042130]">
                    {selectedService.label[lang]}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#666666]">
                    {lang === "th" ? "วันและเวลา" : "Date & Time"}
                  </p>
                  <p className="font-bold text-[#0F766E]">
                    {formatBookingDate(preferredDate, lang)} · {preferredTime}
                    {lang === "th" ? " น." : ""}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#666666]">
                    {lang === "th" ? "สัตว์เลี้ยง" : "Pet"}
                  </p>
                  <p className="font-semibold text-[#042130]">
                    {petName} ({selectedSpeciesLabel})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#666666]">
                    {lang === "th" ? "ผู้ปกครอง" : "Pet Parent"}
                  </p>
                  <p className="font-semibold text-[#042130]">{ownerName}</p>
                </div>
                {selectedBranch && (
                  <div className="col-span-2">
                    <p className="text-[11px] text-[#666666]">
                      {lang === "th" ? "สาขา" : "Branch"}
                    </p>
                    <p className="font-semibold text-[#042130]">
                      {selectedBranch.name}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  className="flex-1"
                  onClick={() => {
                    setSubmittedRef(null);
                    setActiveTab("status");
                    void handleCheckStatus(phone);
                  }}
                >
                  <Search className="h-4 w-4" />
                  {lang === "th" ? "เช็คสถานะการจอง" : "Track Booking Status"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setSubmittedRef(null);
                    setSymptoms("");
                  }}
                >
                  {lang === "th" ? "จองคิวเพิ่มอีก 1 รายการ" : "Book Another Visit"}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /* Booking Form + Real-time Slots */
          <form onSubmit={handleSubmit} className="sf-tab-enter grid gap-5 lg:grid-cols-3">
            {/* Hidden anti-bot honeypot field */}
            <input
              type="text"
              name="website"
              value={websiteHp}
              onChange={(e) => setWebsiteHp(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            <div className="space-y-5 lg:col-span-2">
              {!configured && (
                <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
                  {lang === "th"
                    ? "ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลคลินิก (โหมดแสดงตัวอย่าง)"
                    : "Clinic database is not connected (Preview mode)"}
                </div>
              )}

              {/* Step 1: Service & Branch */}
              <section className="sf-card rounded-2xl bg-white p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#042130] text-xs font-bold text-white">
                    1
                  </span>
                  <h2 className="text-base font-bold text-[#042130]">
                    {lang === "th" ? "เลือกบริการและสาขา" : "Select Service & Branch"}
                  </h2>
                </div>

                {branches.length > 1 && (
                  <div className="mb-4">
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]">
                      <Building2 className="h-3.5 w-3.5 text-[#0D9488]" />
                      {lang === "th" ? "สาขาที่ต้องการเข้ารับบริการ" : "Branch"}
                    </label>
                    <select
                      value={branchId}
                      onChange={(e) => setBranchId(e.target.value)}
                      className="h-11 w-full rounded-xl border border-[#CCCCCC] bg-white pl-3.5 pr-10 text-sm font-medium leading-normal text-[#101314] transition-colors hover:border-[#0D9488] focus:border-[#0D9488] focus:outline-none"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {SERVICE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = serviceType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setServiceType(opt.value)}
                        className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                          active
                            ? "border-[#0D9488] bg-[#F0FDFA] ring-1 ring-[#0D9488]"
                            : "border-[#E5E5E5] bg-white hover:border-[#0D9488]/60"
                        }`}
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            active
                              ? "bg-[#0F766E] text-white"
                              : "bg-[#F1F5F9] text-[#042130]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#042130]">
                            {opt.label[lang]}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#535862]">
                            {opt.desc[lang]}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Step 2: Date & Real-time Available Slots */}
              <section className="sf-card rounded-2xl bg-white p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#042130] text-xs font-bold text-white">
                      2
                    </span>
                    <h2 className="text-base font-bold text-[#042130]">
                      {lang === "th"
                        ? "เลือกวันและช่วงเวลาที่ว่าง"
                        : "Select Date & Available Time"}
                    </h2>
                  </div>
                  {loadingSlots && (
                    <span className="text-[11px] text-[#0F766E]">
                      {lang === "th"
                        ? "กำลังอัปเดตคิวว่าง..."
                        : "Updating availability..."}
                    </span>
                  )}
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="book-date"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]"
                    >
                      <Calendar className="h-3.5 w-3.5 text-[#0D9488]" />
                      {lang === "th" ? "วันที่ต้องการนัด *" : "Preferred Date *"}
                    </label>
                    <Input
                      id="book-date"
                      type="date"
                      min={todayIso}
                      required
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#042130]">
                      <Clock className="h-3.5 w-3.5 text-[#0D9488]" />
                      {lang === "th"
                        ? "ช่วงเวลาที่ว่าง (อัปเดตเรียลไทม์)"
                        : "Available Time Slots (Real-time)"}
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {slotStates.map((s) => {
                        const active = preferredTime === s.slot && !s.disabled;
                        return (
                          <button
                            key={s.slot}
                            type="button"
                            disabled={s.disabled}
                            onClick={() => setPreferredTime(s.slot)}
                            className={`flex flex-col items-center justify-center rounded-xl border px-3 py-2.5 text-center transition-all ${
                              s.disabled
                                ? "cursor-not-allowed border-[#E5E5E5] bg-[#F8FAFC] text-[#94A3B8]"
                                : active
                                ? "border-[#042130] bg-[#042130] text-white"
                                : "border-[#D2D2D7] bg-white text-[#042130] hover:border-[#0D9488]"
                            }`}
                          >
                            <span className="text-sm font-bold tabular-nums">
                              {s.slot}
                            </span>
                            <span
                              className={`mt-0.5 text-[10px] font-semibold ${
                                s.disabled
                                  ? "text-[#94A3B8]"
                                  : active
                                  ? "text-[#5EEAD4]"
                                  : s.remaining === 1
                                  ? "text-[#B45309]"
                                  : "text-[#0F766E]"
                              }`}
                            >
                              {s.passed
                                ? lang === "th"
                                  ? "เลยเวลา"
                                  : "Passed"
                                : s.remaining === 0
                                ? lang === "th"
                                  ? "เต็มแล้ว"
                                  : "Full"
                                : lang === "th"
                                ? `ว่าง ${s.remaining} คิว`
                                : `${s.remaining} left`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* Step 3: Pet & Owner Info */}
              <section className="sf-card rounded-2xl bg-white p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#042130] text-xs font-bold text-white">
                    3
                  </span>
                  <h2 className="text-base font-bold text-[#042130]">
                    {lang === "th"
                      ? "ข้อมูลสัตว์เลี้ยงและผู้ปกครอง"
                      : "Pet & Contact Details"}
                  </h2>
                </div>

                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]">
                        <PawPrint className="h-3.5 w-3.5 text-[#0D9488]" />
                        {lang === "th" ? "ชื่อสัตว์เลี้ยง *" : "Pet Name *"}
                      </label>
                      <Input
                        required
                        value={petName}
                        onChange={(e) => setPetName(e.target.value)}
                        placeholder={
                          lang === "th" ? "เช่น มะลิ, โมจิ" : "e.g. Milo, Luna"
                        }
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
                        {lang === "th" ? "ชนิดสัตว์" : "Species"}
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {SPECIES_OPTIONS.map((sp) => (
                          <button
                            key={sp.value}
                            type="button"
                            onClick={() => setSpecies(sp.value)}
                            className={`min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                              species === sp.value
                                ? "border-[#0D9488] bg-[#F0FDFA] text-[#0F766E]"
                                : "border-[#E5E5E5] bg-white text-[#535862] hover:bg-[#F8FAFC]"
                            }`}
                          >
                            {sp.label[lang]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]">
                        <User className="h-3.5 w-3.5 text-[#0D9488]" />
                        {lang === "th"
                          ? "ชื่อ-นามสกุลผู้ปกครอง *"
                          : "Owner Full Name *"}
                      </label>
                      <Input
                        required
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder={
                          lang === "th"
                            ? "กรอกชื่อผู้ปกครอง"
                            : "Enter your full name"
                        }
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]">
                        <Phone className="h-3.5 w-3.5 text-[#0D9488]" />
                        {lang === "th"
                          ? "เบอร์โทรศัพท์ติดต่อกลับ *"
                          : "Phone / WhatsApp Number *"}
                      </label>
                      <Input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={
                          lang === "th"
                            ? "08x-xxx-xxxx"
                            : "08x-xxx-xxxx or +66..."
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
                      {lang === "th"
                        ? "LINE ID (ไม่บังคับ)"
                        : "LINE ID / WhatsApp (Optional)"}
                    </label>
                    <Input
                      value={lineId}
                      onChange={(e) => setLineId(e.target.value)}
                      placeholder="@lineid"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
                      {lang === "th"
                        ? "อาการเบื้องต้น หรือรายละเอียดเพิ่มเติม"
                        : "Symptoms or Special Requests"}
                    </label>
                    <textarea
                      rows={3}
                      value={symptoms}
                      onChange={(e) => setSymptoms(e.target.value)}
                      placeholder={
                        lang === "th"
                          ? "เช่น มีอาการซึม ไม่ทานอาหาร 2 วัน / ต้องการตัดขนทรงหมี"
                          : "e.g. Annual vaccine checkup, low appetite, or grooming style"
                      }
                      className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#101314] placeholder:text-[#666666] focus:border-[#0D9488] focus:outline-none"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Right Sticky Summary */}
            <aside className="lg:col-span-1">
              <div className="sf-card sticky top-6 rounded-2xl bg-white p-5 sm:p-6">
                <h3 className="text-sm font-bold text-[#042130]">
                  {lang === "th" ? "สรุปรายการจอง" : "Booking Summary"}
                </h3>

                <dl className="mt-4 space-y-3 border-t border-[#E5E5E5] pt-4 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#666666]">
                      {lang === "th" ? "บริการ" : "Service"}
                    </dt>
                    <dd className="text-right font-semibold text-[#042130]">
                      {selectedService.label[lang]}
                    </dd>
                  </div>
                  {selectedBranch && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#666666]">
                        {lang === "th" ? "สาขา" : "Branch"}
                      </dt>
                      <dd className="text-right font-semibold text-[#042130]">
                        {selectedBranch.name}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#666666]">
                      {lang === "th" ? "วันที่" : "Date"}
                    </dt>
                    <dd className="text-right font-semibold text-[#042130]">
                      {formatBookingDate(preferredDate, lang)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#666666]">
                      {lang === "th" ? "เวลา" : "Time"}
                    </dt>
                    <dd className="text-right font-bold text-[#0F766E]">
                      {preferredTime
                        ? `${preferredTime}${lang === "th" ? " น." : ""}`
                        : lang === "th"
                        ? "ไม่มีคิวว่าง"
                        : "Fully booked"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#666666]">
                      {lang === "th" ? "สัตว์เลี้ยง" : "Pet"}
                    </dt>
                    <dd className="text-right font-semibold text-[#042130]">
                      {petName.trim()
                        ? `${petName.trim()} (${selectedSpeciesLabel})`
                        : "-"}
                    </dd>
                  </div>
                </dl>

                <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-[11px] leading-relaxed text-[#535862]">
                  <input
                    type="checkbox"
                    checked={pdpaAccepted}
                    onChange={(e) => setPdpaAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#CCCCCC] accent-[#0F766E]"
                  />
                  <span>
                    {lang === "th" ? (
                      <>
                        ข้าพเจ้าได้อ่านและยอมรับ{" "}
                        <a
                          href="/privacy"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#0F766E] underline"
                        >
                          นโยบายความเป็นส่วนตัว
                        </a>{" "}
                        และ{" "}
                        <a
                          href="/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#0F766E] underline"
                        >
                          ข้อกำหนดการใช้งาน
                        </a>
                      </>
                    ) : (
                      <>
                        I acknowledge the{" "}
                        <a
                          href="/privacy"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#0F766E] underline"
                        >
                          Privacy Policy
                        </a>{" "}
                        and{" "}
                        <a
                          href="/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#0F766E] underline"
                        >
                          Terms & Conditions
                        </a>
                      </>
                    )}
                  </span>
                </label>

                <Button
                  type="submit"
                  disabled={submitting || !configured || !preferredTime || !pdpaAccepted}
                  className="mt-4 w-full"
                >
                  {submitting
                    ? lang === "th"
                      ? "กำลังส่งคำขอ..."
                      : "Submitting..."
                    : lang === "th"
                    ? "ยืนยันส่งคำขอจองคิว"
                    : "Confirm Booking Request"}
                </Button>

                <p className="mt-3 text-center text-[11px] leading-relaxed text-[#666666]">
                  {lang === "th"
                    ? "หลังส่งคำขอ สามารถกลับมาตรวจสอบสถานะการอนุมัติได้ที่แท็บ เช็คสถานะคิว"
                    : "Track your confirmation status anytime in the Check Status tab."}
                </p>
              </div>
            </aside>
          </form>
        )}
      </main>

      <footer className="mx-auto mt-6 max-w-4xl px-4 text-center text-[11px] text-[#666666] sm:px-6">
        <LegalLinks
          lang={lang}
          linkClassName="hover:text-[#0F766E]"
          separatorClassName="text-[#CBD5E1]"
        />
      </footer>
    </div>
  );
}
