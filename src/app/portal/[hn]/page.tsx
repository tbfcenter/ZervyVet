"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import {
  AlertTriangle,
  Calendar,
  CalendarCheck,
  Lock,
  MapPin,
  PawPrint,
  Phone,
  Printer,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { GENDER_SYMBOL } from "@/lib/labels";
import { formatThaiDate, getBangkokTodayIso } from "@/lib/utils";
import type {
  Appointment,
  ClinicSettings,
  Owner,
  Pet,
  VaccineRecord,
} from "@/types/database";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PetDetail extends Pet {
  owners?: Pick<Owner, "full_name" | "phone"> | null;
}

interface PortalAttachment {
  id: string;
  visit_id: string;
  file_url: string;
  caption: string | null;
}

interface WeightPoint {
  weight_kg: number;
  recorded_at: string;
}

const SPECIES_LABEL: Record<string, string> = {
  dog: "สุนัข",
  cat: "แมว",
  exotic: "สัตว์พิเศษ",
  other: "สัตว์เลี้ยง",
};

function groupPortalAttachments(rows: PortalAttachment[]) {
  const groupedStickers: Record<
    string,
    Array<{ id: string; file_url: string; caption: string | null }>
  > = {};
  const groupedSigs: Record<
    string,
    { file_url: string; caption: string | null }
  > = {};

  for (const row of rows) {
    if (row.caption?.startsWith("ลายเซ็นสัตวแพทย์")) {
      groupedSigs[row.visit_id] = {
        file_url: row.file_url,
        caption: row.caption,
      };
    } else {
      if (!groupedStickers[row.visit_id]) groupedStickers[row.visit_id] = [];
      groupedStickers[row.visit_id].push({
        id: row.id,
        file_url: row.file_url,
        caption: row.caption,
      });
    }
  }
  return { groupedStickers, groupedSigs };
}

function PetParentPortalInner() {
  const params = useParams<{ hn: string }>();
  const searchParams = useSearchParams();
  const hnCode = decodeURIComponent(params?.hn ?? "");
  const shareToken = searchParams.get("k")?.trim() || "";
  const configured = isSupabaseConfigured();
  const todayIso = getBangkokTodayIso();

  const [clinic, setClinic] = useState<
    Pick<ClinicSettings, "clinic_name" | "phone" | "address" | "logo_url">
  >({
    clinic_name: "Zervy Vet",
    phone: null,
    address: null,
    logo_url: null,
  });
  const [pet, setPet] = useState<PetDetail | null>(null);
  const [vaccines, setVaccines] = useState<VaccineRecord[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [weights, setWeights] = useState<WeightPoint[]>([]);
  const [stickersByVisitId, setStickersByVisitId] = useState<
    Record<string, Array<{ id: string; file_url: string; caption: string | null }>>
  >({});
  const [signaturesByVisitId, setSignaturesByVisitId] = useState<
    Record<string, { file_url: string; caption: string | null }>
  >({});
  const [accessError, setAccessError] = useState<
    "token_required" | "invalid_token" | null
  >(null);
  const [previewPhoto, setPreviewPhoto] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [loading, setLoading] = useState(configured);

  useEffect(() => {
    if (typeof window === "undefined" || !hnCode) return;
    void QRCode.toDataURL(window.location.href, {
      width: 140,
      margin: 1,
      color: { dark: "#042130", light: "#FFFFFF" },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [hnCode, shareToken]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !hnCode) {
      setLoading(false);
      return;
    }

    void (async () => {
      setLoading(true);
      setAccessError(null);

      const { data: setRow } = await supabase
        .from("clinic_settings")
        .select("clinic_name, phone, address, logo_url")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (setRow) {
        const s = setRow as Pick<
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

      // 1) Prefer upgraded Phase 2 RPC get_pet_passport(p_hn_code, p_token)
      //    which returns stickers & vet signatures directly without exposing visit_attachments to anon!
      let rpcRes =
        typeof supabase.rpc === "function"
          ? await supabase.rpc("get_pet_passport", {
              p_hn_code: hnCode,
              p_token: shareToken || null,
            })
          : { data: null, error: new Error("no rpc") };

      // Graceful fallback if remote DB only has Phase 0 1-arg RPC
      if (
        rpcRes.error &&
        String(rpcRes.error.message ?? "")
          .toLowerCase()
          .includes("could not find the function") &&
        typeof supabase.rpc === "function"
      ) {
        rpcRes = await supabase.rpc("get_pet_passport", { p_hn_code: hnCode });
      }

      if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
        const payload = rpcRes.data as {
          error?: "token_required" | "invalid_token";
          pet?: PetDetail | null;
          vaccines?: VaccineRecord[];
          appointments?: Appointment[];
          attachments?: PortalAttachment[];
          weights?: WeightPoint[];
        };

        if (payload.error === "token_required" || payload.error === "invalid_token") {
          setAccessError(payload.error);
          setPet(null);
          setLoading(false);
          return;
        }

        if (payload.pet) {
          setPet(payload.pet);
          const vacList = payload.vaccines ?? [];
          setVaccines(vacList);
          setAppointments(
            payload.pet.status === "deceased" ? [] : (payload.appointments ?? [])
          );
          if (Array.isArray(payload.weights)) {
            setWeights(
              payload.weights
                .map((w) => {
                  const raw = w as unknown as {
                    weight_kg?: number;
                    recorded_at?: string;
                    date_iso?: string;
                  };
                  return {
                    weight_kg: Number(raw.weight_kg ?? 0),
                    recorded_at: String(raw.recorded_at ?? raw.date_iso ?? ""),
                  };
                })
                .filter((w) => w.weight_kg > 0 && w.recorded_at)
            );
          }

          if (Array.isArray(payload.attachments)) {
            const { groupedStickers, groupedSigs } = groupPortalAttachments(
              payload.attachments
            );
            setStickersByVisitId(groupedStickers);
            setSignaturesByVisitId(groupedSigs);
          } else {
            // Fallback query if running against pre-Phase-2 RPC (works for logged-in staff / demo)
            const visitIds = Array.from(
              new Set(
                vacList.map((v) => v.visit_id).filter((id): id is string => Boolean(id))
              )
            );
            if (visitIds.length > 0) {
              const { data: attData } = await supabase
                .from("visit_attachments")
                .select("id, visit_id, file_url, caption")
                .in("visit_id", visitIds)
                .or("caption.ilike.สติ๊กเกอร์วัคซีน%,caption.ilike.ลายเซ็นสัตวแพทย์%");
              if (Array.isArray(attData)) {
                const { groupedStickers, groupedSigs } = groupPortalAttachments(
                  attData as PortalAttachment[]
                );
                setStickersByVisitId(groupedStickers);
                setSignaturesByVisitId(groupedSigs);
              }
            }
          }
          setLoading(false);
          return;
        }
      }

      // 2) Fallback for demo mode / pre-migration
      const { data: petData } = await supabase
        .from("pets")
        .select("*, owners:owner_id (full_name, phone)")
        .eq("hn_code", hnCode)
        .maybeSingle();

      if (petData) {
        const found = petData as PetDetail;
        const { data: sessData } =
          supabase.auth && typeof supabase.auth.getSession === "function"
            ? await supabase.auth.getSession()
            : { data: { session: null } };
        const isLoggedIn = Boolean(sessData?.session);
        if (!isLoggedIn && found.passport_token) {
          if (!shareToken) {
            setAccessError("token_required");
            setLoading(false);
            return;
          }
          if (shareToken !== found.passport_token) {
            setAccessError("invalid_token");
            setLoading(false);
            return;
          }
        } else if (found.passport_token && shareToken && shareToken !== found.passport_token) {
          setAccessError("invalid_token");
          setLoading(false);
          return;
        }
        setPet(found);

        const [vacRes, apptRes] = await Promise.all([
          supabase
            .from("vaccine_records")
            .select("*")
            .eq("pet_id", found.id)
            .order("administered_date", { ascending: false }),
          found.status === "deceased"
            ? Promise.resolve({ data: [], error: null })
            : supabase
                .from("appointments")
                .select("*")
                .eq("pet_id", found.id)
                .gte("appointment_date", todayIso)
                .neq("status", "cancelled")
                .order("appointment_date", { ascending: true }),
        ]);

        const vacList = (!vacRes.error ? (vacRes.data ?? []) : []) as VaccineRecord[];
        setVaccines(vacList);
        if (!apptRes.error) setAppointments((apptRes.data ?? []) as Appointment[]);

        const visitIds = Array.from(
          new Set(
            vacList.map((v) => v.visit_id).filter((id): id is string => Boolean(id))
          )
        );
        if (visitIds.length > 0) {
          const { data: attData } = await supabase
            .from("visit_attachments")
            .select("id, visit_id, file_url, caption")
            .in("visit_id", visitIds)
            .or("caption.ilike.สติ๊กเกอร์วัคซีน%,caption.ilike.ลายเซ็นสัตวแพทย์%");
          if (Array.isArray(attData)) {
            const { groupedStickers, groupedSigs } = groupPortalAttachments(
              attData as PortalAttachment[]
            );
            setStickersByVisitId(groupedStickers);
            setSignaturesByVisitId(groupedSigs);
          }
        }
      }
      setLoading(false);
    })();
  }, [hnCode, shareToken, todayIso]);

  return (
    <div className="min-h-screen bg-[#F6F9FA] pb-12 print:bg-white print:pb-0">
      {/* Branded Deep Navy Clinic Header (consistent with /book) */}
      <header className="bg-[#042130] text-white print:border-b print:border-black print:bg-white print:text-black">
        <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {clinic.logo_url ? (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={clinic.logo_url}
                    alt={clinic.clinic_name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#042130]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/zervy-logo.jpg"
                    alt="Zervy Vet"
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div>
                <p className="text-base font-bold tracking-tight">
                  {clinic.clinic_name}
                </p>
                {clinic.address ? (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-[#CBD5E1] print:text-[#535862]">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                    <span>{clinic.address}</span>
                  </p>
                ) : (
                  <p className="text-xs text-[#5EEAD4] print:text-[#535862]">
                    สมุดวัคซีนและประวัติสุขภาพสัตว์เลี้ยงดิจิทัล
                  </p>
                )}
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              {clinic.phone && (
                <a
                  href={`tel:${clinic.phone.replace(/[^0-9+]/g, "")}`}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <Phone className="h-3.5 w-3.5 text-[#5EEAD4]" />
                  {clinic.phone}
                </a>
              )}
              <Link
                href="/book"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#0D9488] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#115E59]"
              >
                <CalendarCheck className="h-3.5 w-3.5" />
                จองคิวออนไลน์
              </Link>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto mt-6 max-w-2xl space-y-5 px-4 sm:px-6">
        {loading ? (
          <Card>
            <CardBody className="space-y-3 py-8">
              <div className="sf-skeleton h-5 w-1/2 rounded" />
              <div className="sf-skeleton h-4 w-2/3 rounded" />
              <div className="sf-skeleton h-20 w-full rounded-xl" />
            </CardBody>
          </Card>
        ) : accessError ? (
          <Card>
            <CardBody className="space-y-3 py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-[#042130]">
                {accessError === "invalid_token"
                  ? "ลิงก์สมุดวัคซีนไม่ถูกต้องหรือถูกเปลี่ยนรหัสแล้ว"
                  : "ลิงก์นี้จำเป็นต้องใช้รหัสยืนยันความปลอดภัย (QR Code)"}
              </h2>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-[#535862]">
                เพื่อปกป้องข้อมูลส่วนตัวของเจ้าของและสัตว์เลี้ยง กรุณาสแกน QR Code
                หรือขอลิงก์สมุดวัคซีนดิจิทัลฉบับล่าสุดจากคลินิก
              </p>
            </CardBody>
          </Card>
        ) : !pet ? (
          <Card>
            <CardBody className="py-12 text-center text-sm text-[#666666]">
              ไม่พบข้อมูลสมุดวัคซีนสำหรับรหัส{" "}
              <strong className="text-[#042130]">{hnCode}</strong>
            </CardBody>
          </Card>
        ) : (
          <>
            {/* Pet Identity Passport Card */}
            <Card>
              <CardBody className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#E5E5E5] bg-[#F0FDFA] text-[#0F766E]">
                    {pet.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pet.photo_url}
                        alt={pet.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <PawPrint className="h-8 w-8" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-bold text-[#042130]">
                        {pet.name}
                      </h1>
                      <Badge tone="brand">{pet.hn_code}</Badge>
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#535862]">
                      {SPECIES_LABEL[pet.species] ?? pet.species}
                      {pet.breed ? ` · ${pet.breed}` : ""}
                      {" · "}
                      {GENDER_SYMBOL[pet.gender ?? "unknown"]}
                      {pet.is_neutered ? " (ทำหมันแล้ว)" : ""}
                      {" · น้ำหนัก "}
                      {pet.weight_kg != null ? `${pet.weight_kg} กก.` : "-"}
                    </p>
                    <p className="mt-0.5 text-xs text-[#666666]">
                      เจ้าของ: {pet.owners?.full_name ?? "-"}
                    </p>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="no-print mt-2.5 inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#0F766E] bg-white px-3 text-[11px] font-semibold text-[#0F766E] hover:bg-[#F0FDFA]"
                    >
                      <Printer className="h-3 w-3" />
                      พิมพ์ / บันทึกสมุดวัคซีน
                    </button>
                  </div>
                </div>

                {qrDataUrl && (
                  <div className="flex flex-col items-center rounded-xl border border-[#E5E5E5] bg-white p-2 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={`QR ${pet.hn_code}`}
                      className="h-20 w-20"
                    />
                    <span className="mt-1 text-[10px] font-semibold text-[#535862]">
                      สแกนเปิดสมุดวัคซีน
                    </span>
                  </div>
                )}
              </CardBody>

              {pet.status === "deceased" && (
                <div className="border-t border-[#E5E5E5] bg-[#F6F9FA] px-5 py-2.5 text-xs font-medium text-[#535862]">
                  อยู่ในความทรงจำ · ระบบหยุดการแจ้งเตือนนัดหมายและวัคซีนอัตโนมัติแล้ว
                </div>
              )}
              {pet.allergies && (
                <div className="border-t border-red-100 bg-red-600 px-5 py-2 text-xs font-semibold text-white">
                  <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" />
                  ประวัติแพ้ยา: {pet.allergies}
                </div>
              )}
            </Card>

            {/* Upcoming Appointments */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#0D9488]" />
                  <h2 className="text-sm font-bold text-[#042130]">
                    นัดหมายที่กำลังจะถึง ({appointments.length})
                  </h2>
                </div>
              </CardHeader>
              <CardBody>
                {appointments.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[#666666]">
                    ไม่มีนัดหมายล่วงหน้าในขณะนี้
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E5E5E5] text-sm">
                    {appointments.map((a) => (
                      <li
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <span className="font-semibold text-[#042130]">
                          {a.reason || a.queue_type}
                        </span>
                        <Badge tone="brand">
                          {formatThaiDate(a.appointment_date)}{" "}
                          {a.appointment_time?.slice(0, 5)
                            ? `${a.appointment_time.slice(0, 5)} น.`
                            : ""}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>

            {/* Weight Trend Chart */}
            {weights.length > 0 && (() => {
              const sorted = [...weights].sort((a, b) =>
                a.recorded_at.localeCompare(b.recorded_at)
              );
              const vals = sorted.map((w) => w.weight_kg);
              const minVal = Math.min(...vals);
              const maxVal = Math.max(...vals);
              const span = maxVal - minVal || 1;
              const W = 520;
              const H = 130;
              const padX = 28;
              const padY = 18;
              const pts = sorted.map((w, idx) => {
                const x =
                  sorted.length === 1
                    ? W / 2
                    : padX + (idx / (sorted.length - 1)) * (W - padX * 2);
                const y =
                  padY + (1 - (w.weight_kg - minVal) / span) * (H - padY * 2);
                return { x, y, ...w };
              });
              const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
              const latest = sorted[sorted.length - 1];
              const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
              const diff = prev ? Number((latest.weight_kg - prev.weight_kg).toFixed(2)) : null;

              return (
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-4 w-4 text-[#0D9488]" />
                        <h2 className="text-sm font-bold text-[#042130]">
                          แนวโน้มน้ำหนักตัว ({sorted.length} ครั้งล่าสุด)
                        </h2>
                      </div>
                      <span className="text-xs font-bold text-[#0F766E]">
                        ล่าสุด {latest.weight_kg} กก.
                        {diff != null && diff !== 0 && (
                          <span className="ml-1 font-medium text-[#535862]">
                            ({diff > 0 ? `+${diff}` : diff} กก.)
                          </span>
                        )}
                      </span>
                    </div>
                  </CardHeader>
                  <CardBody>
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className="h-36 w-full overflow-visible"
                      role="img"
                      aria-label="กราฟแนวโน้มน้ำหนักสัตว์เลี้ยง"
                    >
                      <line
                        x1={padX}
                        y1={H - padY}
                        x2={W - padX}
                        y2={H - padY}
                        stroke="#E5E5E5"
                        strokeWidth="1"
                      />
                      {pts.length >= 2 && (
                        <polyline
                          fill="none"
                          stroke="#0D9488"
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          points={polyline}
                        />
                      )}
                      {pts.map((p, idx) => (
                        <g key={`${p.recorded_at}-${idx}`}>
                          <circle cx={p.x} cy={p.y} r="4.5" fill="#0F766E" stroke="#FFFFFF" strokeWidth="2" />
                          <text
                            x={p.x}
                            y={Math.max(11, p.y - 9)}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="700"
                            fill="#042130"
                          >
                            {p.weight_kg}
                          </text>
                          {(idx === 0 || idx === pts.length - 1 || pts.length <= 6) && (
                            <text
                              x={p.x}
                              y={H - 3}
                              textAnchor="middle"
                              fontSize="9"
                              fill="#64748B"
                            >
                              {formatThaiDate(p.recorded_at)}
                            </text>
                          )}
                        </g>
                      ))}
                    </svg>
                  </CardBody>
                </Card>
              );
            })()}

            {/* Vaccine & Deworming Records */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0D9488]" />
                  <h2 className="text-sm font-bold text-[#042130]">
                    ประวัติวัคซีนและป้องกันปรสิต ({vaccines.length})
                  </h2>
                </div>
              </CardHeader>
              <CardBody>
                {vaccines.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#666666]">
                    ยังไม่มีบันทึกประวัติการฉีดวัคซีน
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E5E5E5] text-xs">
                    {vaccines.map((v) => {
                      const isOverdue =
                        pet.status !== "deceased" &&
                        Boolean(v.next_due_date && v.next_due_date < todayIso);
                      return (
                        <li key={v.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[#042130]">
                              {v.vaccine_name}
                            </span>
                            <span className="font-medium text-[#535862]">
                              ฉีดเมื่อ {formatThaiDate(v.administered_date)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {v.lot_no ? (
                              <span className="text-[11px] text-[#666666]">
                                Lot: {v.lot_no}
                                {v.vet_name ? ` · ผู้ฉีด: ${v.vet_name}` : ""}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#666666]">
                                {v.vet_name ? `ผู้ฉีด: ${v.vet_name}` : ""}
                              </span>
                            )}
                            {pet.status !== "deceased" && v.next_due_date && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  isOverdue
                                    ? "bg-red-50 text-red-700"
                                    : "bg-[#F0FDFA] text-[#0F766E]"
                                }`}
                              >
                                {isOverdue ? "ครบกำหนดกระตุ้น: " : "นัดกระตุ้นถัดไป: "}
                                {formatThaiDate(v.next_due_date)}
                              </span>
                            )}
                          </div>

                          {v.visit_id &&
                            (signaturesByVisitId[v.visit_id] ||
                              (stickersByVisitId[v.visit_id] &&
                                stickersByVisitId[v.visit_id].length > 0)) && (
                              <div className="mt-2 flex flex-wrap items-center gap-2.5 pt-1">
                                {signaturesByVisitId[v.visit_id] && (
                                  <div className="flex items-center gap-2 rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1.5">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={signaturesByVisitId[v.visit_id].file_url}
                                      alt="ลายเซ็นสัตวแพทย์"
                                      className="h-9 max-w-[110px] object-contain"
                                    />
                                    <span className="text-[10px] font-medium text-[#535862]">
                                      รับรองโดยสัตวแพทย์
                                    </span>
                                  </div>
                                )}
                                {(stickersByVisitId[v.visit_id] ?? []).map((st) => (
                                  <button
                                    key={st.id}
                                    type="button"
                                    onClick={() =>
                                      setPreviewPhoto({
                                        url: st.file_url,
                                        caption:
                                          st.caption || `สติ๊กเกอร์วัคซีน · ${v.vaccine_name}`,
                                      })
                                    }
                                    className="group flex items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#F8FAFC] p-1.5 text-left transition-colors hover:border-[#0D9488]"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={st.file_url}
                                      alt={st.caption || "รูปสติ๊กเกอร์วัคซีน"}
                                      className="h-11 w-14 rounded object-cover"
                                    />
                                    <span className="pr-1.5 text-[11px] font-semibold text-[#0F766E] group-hover:underline">
                                      ดูรูปสติ๊กเกอร์ &amp; ลายเซ็นหมอ
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <p className="mt-4 rounded-lg border border-[#E5E5E5] bg-[#F8FAFC] px-3 py-2 text-[11px] leading-relaxed text-[#535862]">
                  หมายเหตุ: เอกสารดิจิทัลนี้ใช้สำหรับอ้างอิงประวัติวัคซีนและส่งต่อข้อมูลระหว่างคลินิก
                  สำหรับการเดินทางต่างประเทศหรือด่านกักกันสัตว์ กรุณาแสดงสมุดวัคซีนฉบับจริงที่มีสติ๊กเกอร์และลายเซ็นสัตวแพทย์ควบคู่กัน
                </p>
              </CardBody>
            </Card>
          </>
        )}

        {previewPhoto && (
          <div
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/75 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setPreviewPhoto(null)}
          >
            <div
              className="max-w-lg overflow-hidden rounded-2xl bg-white p-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhoto.url}
                alt={previewPhoto.caption}
                className="max-h-[70vh] w-full rounded-xl object-contain"
              />
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#042130]">
                  {previewPhoto.caption}
                </p>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  className="rounded-lg bg-[#042130] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        )}

        <p className="pt-2 text-center text-[11px] text-[#94A3B8]">
          สมุดวัคซีนดิจิทัล · ระบบบริหารคลินิกรักษาสัตว์ Zervy Vet
        </p>
      </div>
    </div>
  );
}

export default function PetParentPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F9FA] text-sm text-[#535862]">
          กำลังโหลดสมุดวัคซีนดิจิทัล...
        </div>
      }
    >
      <PetParentPortalInner />
    </Suspense>
  );
}
