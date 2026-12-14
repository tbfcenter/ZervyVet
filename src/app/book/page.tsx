"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Home,
  MapPin,
  PawPrint,
  Phone,
  Scissors,
  Stethoscope,
  Syringe,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type {
  AppointmentQueueType,
  Branch,
  ClinicSettings,
  PetSpecies,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const SERVICE_OPTIONS: Array<{
  value: AppointmentQueueType;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: "medical",
    label: "ตรวจรักษา (OPD)",
    desc: "ตรวจสุขภาพ ป่วย ซึม ตรวจเลือด",
    icon: Stethoscope,
  },
  {
    value: "vaccine",
    label: "ฉีดวัคซีน",
    desc: "วัคซีนประจำปี ถ่ายพยาธิ เห็บหมัด",
    icon: Syringe,
  },
  {
    value: "grooming",
    label: "อาบน้ำ-ตัดขน",
    desc: "อาบน้ำ เป่าขน ตัดแต่งทรง สปา",
    icon: Scissors,
  },
  {
    value: "boarding",
    label: "ฝากเลี้ยง",
    desc: "ห้องพักสุนัข คอนโดแมว ดูแลรายวัน",
    icon: Home,
  },
];

const SPECIES_OPTIONS: Array<{ value: PetSpecies; label: string }> = [
  { value: "dog", label: "สุนัข" },
  { value: "cat", label: "แมว" },
  { value: "exotic", label: "สัตว์พิเศษ" },
  { value: "other", label: "อื่นๆ" },
];

const TIME_SLOTS = ["09:00", "10:00", "11:00", "13:30", "15:00", "16:30", "18:00"];
const BOOK_PROFILE_KEY = "zervy_vet_book_customer_v1";

export default function PublicBookingPage() {
  const configured = isSupabaseConfigured();
  const todayIso = getBangkokTodayIso();

  const [clinic, setClinic] = useState<Pick<
    ClinicSettings,
    "clinic_name" | "phone" | "address" | "logo_url"
  >>({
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
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Remember returning pet parent info on their device so they never have to re-type
  useEffect(() => {
    if (typeof window === "undefined") return;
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
      if (saved.phone) setPhone(saved.phone);
      if (saved.lineId) setLineId(saved.lineId);
      if (saved.petName) setPetName(saved.petName);
      if (saved.species) setSpecies(saved.species);
    } catch {
      // Ignore malformed local storage
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    void (async () => {
      const [setRes, brRes] = await Promise.all([
        supabase
          .from("clinic_settings")
          .select("clinic_name, phone, address, logo_url")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("branches")
          .select("*")
          .eq("is_active", true)
          .order("code", { ascending: true }),
      ]);

      if (!setRes.error && setRes.data) {
        const s = setRes.data as Pick<
          ClinicSettings,
          "clinic_name" | "phone" | "address" | "logo_url"
        >;
        setClinic({
          clinic_name: s.clinic_name || "Zervy Vet",
          phone: s.phone ?? null,
          address: s.address ?? null,
          logo_url: s.logo_url ?? null,
        });
      }

      if (!brRes.error && brRes.data) {
        const list = brRes.data as Branch[];
        setBranches(list);
        if (list.length > 0) setBranchId(list[0].id);
      }
    })();
  }, []);

  const selectedService =
    SERVICE_OPTIONS.find((s) => s.value === serviceType) ?? SERVICE_OPTIONS[0];
  const selectedBranch = branches.find((b) => b.id === branchId) ?? null;
  const selectedSpeciesLabel =
    SPECIES_OPTIONS.find((s) => s.value === species)?.label ?? species;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ownerName.trim() || !phone.trim() || !petName.trim()) {
      toast.error("กรุณากรอกชื่อสัตว์เลี้ยง ชื่อผู้ปกครอง และเบอร์โทรศัพท์");
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      toast.error("ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลคลินิก");
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.from("online_bookings").insert({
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
      });

      if (error) throw new Error(error.message);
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
      setSubmitted(true);
      toast.success("ส่งคำขอจองคิวเรียบร้อยแล้ว");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งคำขอจองคิวไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F9FA] pb-12">
      {/* Branded Deep Navy Clinic Header */}
      <header className="bg-[#042130] text-white">
        <div className="mx-auto max-w-4xl px-4 py-7 sm:px-6 sm:py-9">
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
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                    <span>{clinic.address}</span>
                  </p>
                )}
              </div>
            </div>

            {clinic.phone && (
              <a
                href={`tel:${clinic.phone.replace(/[^0-9+]/g, "")}`}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Phone className="h-3.5 w-3.5 text-[#5EEAD4]" />
                {clinic.phone}
              </a>
            )}
          </div>

          <div className="mt-6 border-t border-white/10 pt-5">
            <h1 className="text-xl font-bold sm:text-2xl">จองคิวออนไลน์ล่วงหน้า</h1>
            <p className="mt-1 text-xs text-[#CBD5E1] sm:text-sm">
              เลือกบริการ วันเวลา และแจ้งอาการเบื้องต้นล่วงหน้า เพื่อลดเวลารอหน้าเคาน์เตอร์
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto -mt-4 max-w-4xl px-4 sm:px-6">
        {submitted ? (
          <div className="sf-card mx-auto max-w-xl overflow-hidden rounded-2xl bg-white">
            <div className="border-b border-[#E5E5E5] bg-[#F6F9FA] px-6 py-7 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#0F766E] text-white">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-[#042130]">
                ได้รับคำขอจองคิวเรียบร้อยแล้ว
              </h2>
              <p className="mt-1 text-xs text-[#535862]">
                เจ้าหน้าที่จะตรวจสอบตารางนัดและยืนยันคิวให้ผ่านเบอร์ {phone}
              </p>
            </div>

            <div className="space-y-4 p-6">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-4 text-sm">
                <div>
                  <p className="text-[11px] text-[#666666]">บริการที่เลือก</p>
                  <p className="font-bold text-[#042130]">{selectedService.label}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#666666]">วันและเวลา</p>
                  <p className="font-bold text-[#0F766E]">
                    {formatThaiDate(preferredDate)} · {preferredTime} น.
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#666666]">สัตว์เลี้ยง</p>
                  <p className="font-semibold text-[#042130]">
                    {petName} ({selectedSpeciesLabel})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#666666]">ผู้ปกครอง</p>
                  <p className="font-semibold text-[#042130]">{ownerName}</p>
                </div>
                {selectedBranch && (
                  <div className="col-span-2 border-t border-[#E5E5E5] pt-2">
                    <p className="text-[11px] text-[#666666]">สาขา</p>
                    <p className="font-semibold text-[#042130]">{selectedBranch.name}</p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-[#666666]">
                  กรุณามาก่อนเวลานัดประมาณ 10 นาที
                </span>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSubmitted(false);
                    setPetName("");
                    setSymptoms("");
                  }}
                >
                  จองคิวเพิ่มอีกตัว
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Form Column */}
            <div className="space-y-5 lg:col-span-8">
              {/* Section 1: Service Picker */}
              <section className="sf-card rounded-2xl bg-white p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0F766E] text-xs font-bold text-white">
                    1
                  </span>
                  <h2 className="text-sm font-bold text-[#042130] sm:text-base">
                    เลือกบริการที่ต้องการ
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SERVICE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = serviceType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setServiceType(opt.value)}
                        className={`flex min-h-[72px] items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[#0F766E] bg-[#ECF5FA] ring-1 ring-[#0F766E]"
                            : "border-[#E5E5E5] bg-white hover:border-[#0D9488] hover:bg-[#F6F9FA]"
                        }`}
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            active
                              ? "bg-[#0F766E] text-white"
                              : "bg-[#F6F9FA] text-[#0F766E]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#042130]">{opt.label}</p>
                          <p className="mt-0.5 text-[11px] text-[#535862]">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Section 2: Branch, Date & Time Slots */}
              <section className="sf-card rounded-2xl bg-white p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0F766E] text-xs font-bold text-white">
                    2
                  </span>
                  <h2 className="text-sm font-bold text-[#042130] sm:text-base">
                    เลือกสาขา วัน และเวลาที่สะดวก
                  </h2>
                </div>

                <div className="space-y-4">
                  {branches.length > 0 && (
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]">
                        <Building2 className="h-3.5 w-3.5 text-[#0D9488]" />
                        สาขาที่เข้ารับบริการ
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {branches.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setBranchId(b.id)}
                            className={`min-h-[40px] rounded-[45px] border px-4 text-xs font-semibold transition-colors ${
                              branchId === b.id
                                ? "border-[#0F766E] bg-[#0F766E] text-white"
                                : "border-[#CCCCCC] bg-white text-[#535862] hover:border-[#0D9488]"
                            }`}
                          >
                            {b.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="book-date"
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[#0D9488]" />
                        วันที่ต้องการนัด *
                      </label>
                      <Input
                        id="book-date"
                        required
                        type="date"
                        min={todayIso}
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                      />
                    </div>

                    <div className="sm:col-span-7">
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#042130]">
                        <Clock className="h-3.5 w-3.5 text-[#0D9488]" />
                        เวลาที่สะดวก
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {TIME_SLOTS.map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setPreferredTime(slot)}
                            className={`min-h-[38px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                              preferredTime === slot
                                ? "border-[#0F766E] bg-[#0F766E] text-white"
                                : "border-[#CCCCCC] bg-white text-[#042130] hover:border-[#0D9488]"
                            }`}
                          >
                            {slot}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 3: Pet & Owner Details */}
              <section className="sf-card rounded-2xl bg-white p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0F766E] text-xs font-bold text-white">
                    3
                  </span>
                  <h2 className="text-sm font-bold text-[#042130] sm:text-base">
                    ข้อมูลสัตว์เลี้ยงและผู้ปกครอง
                  </h2>
                </div>

                <div className="space-y-4">
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-[#042130]">
                      ชนิดสัตว์เลี้ยง
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {SPECIES_OPTIONS.map((sp) => (
                        <button
                          key={sp.value}
                          type="button"
                          onClick={() => setSpecies(sp.value)}
                          className={`min-h-[40px] rounded-[45px] border px-4 text-xs font-semibold transition-colors ${
                            species === sp.value
                              ? "border-[#0F766E] bg-[#0F766E] text-white"
                              : "border-[#CCCCCC] bg-white text-[#535862] hover:border-[#0D9488]"
                          }`}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="book-pet"
                        className="mb-1 block text-xs font-semibold text-[#042130]"
                      >
                        ชื่อสัตว์เลี้ยง *
                      </label>
                      <Input
                        id="book-pet"
                        required
                        value={petName}
                        onChange={(e) => setPetName(e.target.value)}
                        placeholder="เช่น มะลิ, โกโก้"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="book-owner"
                        className="mb-1 block text-xs font-semibold text-[#042130]"
                      >
                        ชื่อผู้ปกครอง *
                      </label>
                      <Input
                        id="book-owner"
                        required
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="ชื่อ-นามสกุล"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="book-phone"
                        className="mb-1 block text-xs font-semibold text-[#042130]"
                      >
                        เบอร์โทรศัพท์ติดต่อกลับ *
                      </label>
                      <Input
                        id="book-phone"
                        required
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="08x-xxx-xxxx"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="book-line"
                        className="mb-1 block text-xs font-semibold text-[#042130]"
                      >
                        LINE ID (ไม่บังคับ)
                      </label>
                      <Input
                        id="book-line"
                        value={lineId}
                        onChange={(e) => setLineId(e.target.value)}
                        placeholder="@lineid"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="book-symptoms"
                      className="mb-1 block text-xs font-semibold text-[#042130]"
                    >
                      อาการเบื้องต้น หรือรายละเอียดเพิ่มเติม
                    </label>
                    <textarea
                      id="book-symptoms"
                      rows={3}
                      value={symptoms}
                      onChange={(e) => setSymptoms(e.target.value)}
                      placeholder="เช่น ซึม ไม่กินอาหาร 1 วัน, ฉีดวัคซีนรวมประจำปี, หรือขอตัดทรงตุ๊กตา"
                      className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#101314] placeholder:text-[#666666] focus:border-[#0D9488] focus:outline-none"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Right Sticky Summary Column */}
            <aside className="lg:col-span-4">
              <div className="sf-card sticky top-6 rounded-2xl bg-white p-5 sm:p-6">
                <h3 className="border-b border-[#E5E5E5] pb-3 text-sm font-bold text-[#042130]">
                  สรุปรายการจองคิว
                </h3>

                <dl className="mt-4 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <dt className="text-[#666666]">บริการ</dt>
                    <dd className="text-right font-bold text-[#042130]">
                      {selectedService.label}
                    </dd>
                  </div>
                  {selectedBranch && (
                    <div className="flex items-start justify-between gap-2">
                      <dt className="text-[#666666]">สาขา</dt>
                      <dd className="text-right font-semibold text-[#042130]">
                        {selectedBranch.name}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <dt className="text-[#666666]">วันนัด</dt>
                    <dd className="text-right font-bold text-[#0F766E]">
                      {preferredDate ? formatThaiDate(preferredDate) : "-"}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <dt className="text-[#666666]">เวลา</dt>
                    <dd className="text-right font-bold text-[#0F766E]">
                      {preferredTime || "-"} น.
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-2 border-t border-[#E5E5E5] pt-3">
                    <dt className="text-[#666666]">สัตว์เลี้ยง</dt>
                    <dd className="text-right font-semibold text-[#042130]">
                      {petName.trim()
                        ? `${petName.trim()} (${selectedSpeciesLabel})`
                        : selectedSpeciesLabel}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <dt className="flex items-center gap-1 text-[#666666]">
                      <User className="h-3 w-3" />
                      ผู้ปกครอง
                    </dt>
                    <dd className="text-right font-semibold text-[#042130]">
                      {ownerName.trim() || "-"}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitting || !configured}
                  >
                    <CalendarCheck className="h-4 w-4" />
                    {submitting ? "กำลังส่งคำขอจอง..." : "ยืนยันจองคิวออนไลน์"}
                  </Button>
                </div>

                <ul className="mt-4 space-y-1.5 border-t border-[#E5E5E5] pt-4 text-[11px] text-[#535862]">
                  <li>• ไม่มีค่าใช้จ่ายในการจองคิวล่วงหน้า</li>
                  <li>• เจ้าหน้าที่ยืนยันคิวผ่านเบอร์โทรที่ระบุ</li>
                  <li>• กรุณามาก่อนเวลานัดประมาณ 10 นาที</li>
                </ul>
              </div>
            </aside>
          </form>
        )}
      </main>
    </div>
  );
}
