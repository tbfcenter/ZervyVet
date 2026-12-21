"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Maximize2,
  Minimize2,
  PawPrint,
  Receipt,
  Scissors,
  Stethoscope,
  Volume2,
  VolumeX,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useRealtimeTable } from "@/lib/use-realtime-table";

interface TvClinicInfo {
  clinic_name: string;
  logo_url?: string | null;
  phone?: string | null;
}

interface TvOpdRow {
  id: string;
  queue_no: string;
  pet_name: string;
  species: string;
  owner_label?: string;
  visit_type: string;
  status: "waiting" | "in_progress" | "ready_for_payment" | string;
  vet_name?: string | null;
  updated_at?: string;
}

interface TvGroomingRow {
  id: string;
  queue_no: string;
  pet_name: string;
  species: string;
  owner_label?: string;
  status: "waiting" | "bathing" | "drying" | "ready" | string;
  groomer_name?: string | null;
  created_at?: string;
}

const SPECIES_LABEL: Record<string, string> = {
  dog: "สุนัข",
  cat: "แมว",
  exotic: "สัตว์พิเศษ",
  other: "สัตว์เลี้ยง",
};

const GROOMING_STAGE: Record<string, { label: string; color: string }> = {
  waiting: { label: "รอคิว", color: "bg-slate-700 text-slate-100" },
  bathing: { label: "กำลังอาบน้ำ", color: "bg-sky-600 text-white" },
  drying: { label: "เป่าขน/ตัดแต่ง", color: "bg-amber-500 text-white" },
  ready: { label: "พร้อมรับกลับบ้าน", color: "bg-emerald-500 text-white" },
};

function playSoftChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.38);
    });
  } catch {
    // ignore audio block
  }
}

function speakThaiCall(text: string) {
  if (typeof window === "undefined") return;
  playSoftChime();
  if (!("speechSynthesis" in window)) return;
  window.setTimeout(() => {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "th-TH";
      utter.rate = 0.92;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore TTS error
    }
  }, 480);
}

function shortQueueCode(queueNo: string): string {
  const parts = queueNo.split("-");
  if (parts.length >= 3) {
    return `${parts[0]}-${parts[parts.length - 1]}`;
  }
  return queueNo;
}

function QueueTvContent() {
  const searchParams = useSearchParams();
  const branchId = searchParams.get("branch");
  const configured = isSupabaseConfigured();

  const [clinic, setClinic] = useState<TvClinicInfo>({ clinic_name: "Zervy Vet" });
  const [opdRows, setOpdRows] = useState<TvOpdRow[]>([]);
  const [groomingRows, setGroomingRows] = useState<TvGroomingRow[]>([]);
  const [nowStr, setNowStr] = useState("");
  const [dateStr, setDateStr] = useState("");
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [latestBanner, setLatestBanner] = useState<string | null>(null);
  const [syncOk, setSyncOk] = useState(true);

  const prevStatusRef = useRef<Map<string, string> | null>(null);
  const voiceEnabledRef = useRef(false);
  voiceEnabledRef.current = voiceEnabled;

  // Live Bangkok clock
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setNowStr(
        now.toLocaleTimeString("th-TH", {
          timeZone: "Asia/Bangkok",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
      );
      setDateStr(
        now.toLocaleDateString("th-TH", {
          timeZone: "Asia/Bangkok",
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const loadBoard = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      let nextClinic: TvClinicInfo | null = null;
      let nextOpd: TvOpdRow[] = [];
      let nextGroom: TvGroomingRow[] = [];

      const rpcRes =
        typeof supabase.rpc === "function"
          ? await supabase.rpc("get_queue_tv_board", {
              p_branch_id: branchId || null,
            })
          : { data: null, error: new Error("no rpc") };

      if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
        const payload = rpcRes.data as {
          clinic?: TvClinicInfo;
          opd?: TvOpdRow[];
          grooming?: TvGroomingRow[];
        };
        nextClinic = payload.clinic ?? { clinic_name: "Zervy Vet" };
        nextOpd = payload.opd ?? [];
        nextGroom = payload.grooming ?? [];
        setSyncOk(true);
      } else {
        // Graceful fallback for authenticated sessions or pre-migration DB
        const { data: cs } = await supabase
          .from("clinic_settings")
          .select("clinic_name, logo_url, phone")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (cs) {
          nextClinic = cs as TvClinicInfo;
        }
        const [vRes, gRes] = await Promise.all([
          supabase
            .from("visits")
            .select(
              "id, visit_no, visit_type, status, vet_name, updated_at, pets:pet_id (name, species), owners:owner_id (full_name)"
            )
            .in("status", ["waiting", "in_progress", "ready_for_payment"])
            .order("created_at", { ascending: true }),
          supabase
            .from("grooming_orders")
            .select(
              "id, queue_no, status, groomer_name, created_at, pets:pet_id (name, species), owners:owner_id (full_name)"
            )
            .in("status", ["waiting", "bathing", "drying", "ready"])
            .order("created_at", { ascending: true }),
        ]);

        if (!vRes.error && Array.isArray(vRes.data)) {
          nextOpd = vRes.data.map((row) => {
            const r = row as {
              id: string;
              visit_no: string;
              visit_type: string;
              status: string;
              vet_name?: string | null;
              updated_at?: string;
              pets?: { name?: string; species?: string } | null;
              owners?: { full_name?: string } | null;
            };
            const first = (r.owners?.full_name ?? "").trim().split(/\s+/)[0];
            return {
              id: r.id,
              queue_no: r.visit_no,
              pet_name: r.pets?.name ?? "-",
              species: r.pets?.species ?? "dog",
              owner_label: first ? `คุณ${first}` : "",
              visit_type: r.visit_type,
              status: r.status,
              vet_name: r.vet_name ?? null,
              updated_at: r.updated_at,
            };
          });
        }
        if (!gRes.error && Array.isArray(gRes.data)) {
          nextGroom = gRes.data.map((row) => {
            const r = row as {
              id: string;
              queue_no: string;
              status: string;
              groomer_name?: string | null;
              created_at?: string;
              pets?: { name?: string; species?: string } | null;
              owners?: { full_name?: string } | null;
            };
            const first = (r.owners?.full_name ?? "").trim().split(/\s+/)[0];
            return {
              id: r.id,
              queue_no: r.queue_no,
              pet_name: r.pets?.name ?? "-",
              species: r.pets?.species ?? "dog",
              owner_label: first ? `คุณ${first}` : "",
              status: r.status,
              groomer_name: r.groomer_name ?? null,
              created_at: r.created_at,
            };
          });
        }
        setSyncOk(!vRes.error && !gRes.error);
      }

      // Detect queue transitions to trigger voice call banner
      const nextStatusMap = new Map<string, string>();
      const announcements: string[] = [];

      for (const row of nextOpd) {
        nextStatusMap.set(`opd:${row.id}`, row.status);
        const prev = prevStatusRef.current?.get(`opd:${row.id}`);
        if (prev && prev !== row.status) {
          if (row.status === "in_progress") {
            announcements.push(
              `เชิญน้อง ${row.pet_name} ${row.owner_label ?? ""} เข้าห้องตรวจค่ะ`
            );
          } else if (row.status === "ready_for_payment") {
            announcements.push(
              `เชิญเจ้าของน้อง ${row.pet_name} ติดต่อรับยาและชำระเงินที่เคาน์เตอร์ค่ะ`
            );
          }
        }
      }
      for (const row of nextGroom) {
        nextStatusMap.set(`g:${row.id}`, row.status);
        const prev = prevStatusRef.current?.get(`g:${row.id}`);
        if (prev && prev !== row.status && row.status === "ready") {
          announcements.push(
            `น้อง ${row.pet_name} อาบน้ำตัดขนเสร็จเรียบร้อยแล้ว เชิญรับน้องกลับบ้านค่ะ`
          );
        }
      }

      prevStatusRef.current = nextStatusMap;
      if (announcements.length > 0) {
        setLatestBanner(announcements[0]);
        if (voiceEnabledRef.current) {
          speakThaiCall(announcements[0]);
        }
        window.setTimeout(() => {
          setLatestBanner((cur) => (cur === announcements[0] ? null : cur));
        }, 9000);
      }

      if (nextClinic) setClinic(nextClinic);
      setOpdRows(nextOpd);
      setGroomingRows(nextGroom);
    } catch {
      setSyncOk(false);
    }
  }, [branchId]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  useRealtimeTable({
    channelName: "zervy-queue-tv",
    tables: ["visits", "grooming_orders", "clinic_settings"],
    onChange: loadBoard,
    pollIntervalMs: 8000,
    debounceMs: 250,
    enabled: configured,
  });

  async function toggleFullscreen() {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      await document.exitFullscreen?.().catch(() => {});
    }
  }

  function toggleVoice() {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (next) {
      speakThaiCall("เปิดระบบเสียงเรียกคิวอัตโนมัติแล้วค่ะ");
    }
  }

  const inExam = opdRows.filter((r) => r.status === "in_progress");
  const waitingOpd = opdRows.filter((r) => r.status === "waiting");
  const readyBilling = opdRows.filter((r) => r.status === "ready_for_payment");
  const groomingReady = groomingRows.filter((r) => r.status === "ready");
  const groomingActive = groomingRows.filter((r) => r.status !== "ready");

  return (
    <div className="flex min-h-screen flex-col bg-[#02141E] text-white">
      {/* Top TV Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#042130] px-6 py-4 lg:px-10">
        <div className="flex items-center gap-4">
          {clinic.logo_url ? (
            <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={clinic.logo_url}
                alt={clinic.clinic_name}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-teal-400/30 bg-[#031D2A]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/zervy-logo.jpg"
                alt="Zervy Vet"
                className="h-full w-full object-cover"
              />
            </div>
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white lg:text-3xl">
              {clinic.clinic_name}
            </h1>
            <p className="flex items-center gap-2 text-xs text-teal-300 lg:text-sm">
              <span
                className={`inline-block h-2.5 w-2.5 rounded-full ${
                  syncOk ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                }`}
              />
              กระดานเรียกคิวตรวจรักษาและบริการ · อัปเดตอัตโนมัติ
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden text-right sm:block">
            <p className="font-mono text-3xl font-bold tracking-wider text-teal-300 lg:text-4xl">
              {nowStr || "--:--:--"}
            </p>
            <p className="text-xs text-slate-300 lg:text-sm">{dateStr}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoice}
              className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors ${
                voiceEnabled
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-white/20 bg-white/10 text-slate-200 hover:bg-white/15"
              }`}
              title="เปิด/ปิดเสียงเรียกคิวภาษาไทย"
            >
              {voiceEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
              <span className="hidden md:inline">
                {voiceEnabled ? "เสียงเรียก: เปิด" : "เสียงเรียก: ปิด"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/10 text-slate-200 hover:bg-white/15"
              aria-label="เต็มหน้าจอ"
              title="เต็มหน้าจอ"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Live Announcement Banner */}
      {latestBanner && (
        <div className="animate-pulse border-b border-emerald-400/50 bg-emerald-600 px-6 py-3.5 text-center text-lg font-bold text-white lg:text-2xl">
          {latestBanner}
        </div>
      )}

      {/* Main TV Grid */}
      <main className="grid flex-1 grid-cols-1 gap-6 p-6 lg:grid-cols-12 lg:p-8">
        {/* Column 1: Now Serving (OPD In Progress) + Ready for Billing */}
        <section className="flex flex-col gap-6 lg:col-span-5">
          <div className="flex-1 rounded-3xl border border-teal-500/30 bg-[#042130] p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/20 text-teal-300">
                  <Stethoscope className="h-5 w-5" />
                </span>
                <h2 className="text-xl font-bold text-white lg:text-2xl">
                  กำลังตรวจรักษา
                </h2>
              </div>
              <span className="rounded-full bg-teal-500 px-3.5 py-1 text-sm font-bold text-white">
                {inExam.length}
              </span>
            </div>

            {inExam.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center text-slate-400">
                <PawPrint className="mb-2 h-10 w-10 opacity-40" />
                <p className="text-base">ยังไม่มีเคสกำลังตรวจในขณะนี้</p>
              </div>
            ) : (
              <div className="space-y-4">
                {inExam.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-teal-400/40 bg-gradient-to-r from-[#0D9488]/30 to-[#0F766E]/20 p-5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-teal-300">
                        {shortQueueCode(item.queue_no)} ·{" "}
                        {SPECIES_LABEL[item.species] ?? "สัตว์เลี้ยง"}
                      </p>
                      <p className="mt-1 truncate text-3xl font-bold text-white lg:text-4xl">
                        น้อง{item.pet_name}
                      </p>
                      <p className="mt-1 text-sm text-slate-200">
                        {item.owner_label}
                        {item.vet_name ? ` · ${item.vet_name}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-teal-400 px-4 py-2 text-sm font-bold text-[#042130]">
                      เชิญห้องตรวจ
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ready for Pharmacy & Checkout */}
          <div className="rounded-3xl border border-amber-400/30 bg-[#042130] p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <Receipt className="h-5 w-5" />
                </span>
                <h2 className="text-xl font-bold text-white lg:text-2xl">
                  รอรับยา / ชำระเงิน
                </h2>
              </div>
              <span className="rounded-full bg-amber-500 px-3.5 py-1 text-sm font-bold text-[#042130]">
                {readyBilling.length}
              </span>
            </div>

            {readyBilling.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                ไม่มีคิวรอชำระเงิน
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {readyBilling.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4"
                  >
                    <p className="font-mono text-xs font-semibold text-amber-300">
                      {shortQueueCode(item.queue_no)}
                    </p>
                    <p className="truncate text-2xl font-bold text-white">
                      น้อง{item.pet_name}
                    </p>
                    <p className="text-xs text-slate-200">
                      {item.owner_label || "กรุณาติดต่อเคาน์เตอร์"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Column 2: Waiting OPD Queue */}
        <section className="rounded-3xl border border-white/10 bg-[#042130] p-6 shadow-xl lg:col-span-4">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
            <h2 className="text-xl font-bold text-white lg:text-2xl">
              คิวรอตรวจ OPD
            </h2>
            <span className="rounded-full bg-white/15 px-3.5 py-1 text-sm font-bold text-white">
              {waitingOpd.length}
            </span>
          </div>

          {waitingOpd.length === 0 ? (
            <p className="py-12 text-center text-base text-slate-400">
              ไม่มีคิวรอตรวจ
            </p>
          ) : (
            <ul className="space-y-3">
              {waitingOpd.slice(0, 10).map((item, idx) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#031D2A] px-4 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 font-mono text-base font-bold text-teal-300">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xl font-bold text-white">
                        น้อง{item.pet_name}
                      </p>
                      <p className="truncate text-xs text-slate-300">
                        {shortQueueCode(item.queue_no)} ·{" "}
                        {SPECIES_LABEL[item.species] ?? "สัตว์เลี้ยง"}{" "}
                        {item.owner_label ? `· ${item.owner_label}` : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
                    รอเรียก
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Column 3: Grooming Queue */}
        <section className="rounded-3xl border border-white/10 bg-[#042130] p-6 shadow-xl lg:col-span-3">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                <Scissors className="h-5 w-5" />
              </span>
              <h2 className="text-xl font-bold text-white">อาบน้ำ-ตัดขน</h2>
            </div>
            <span className="rounded-full bg-sky-500/30 px-3 py-1 text-sm font-bold text-sky-200">
              {groomingRows.length}
            </span>
          </div>

          {groomingRows.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">
              ไม่มีคิวอาบน้ำ-ตัดขน
            </p>
          ) : (
            <div className="space-y-3">
              {groomingReady.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-emerald-400/50 bg-emerald-500/15 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-300">
                      {item.queue_no}
                    </span>
                    <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      พร้อมรับกลับบ้าน
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xl font-bold text-white">
                    น้อง{item.pet_name}
                  </p>
                  <p className="text-xs text-slate-200">{item.owner_label}</p>
                </div>
              ))}
              {groomingActive.map((item) => {
                const st = GROOMING_STAGE[item.status] ?? {
                  label: item.status,
                  color: "bg-slate-700 text-slate-100",
                };
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-white/10 bg-[#031D2A] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-teal-300">
                        {item.queue_no}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${st.color}`}
                      >
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-lg font-bold text-white">
                      น้อง{item.pet_name}
                    </p>
                    <p className="text-xs text-slate-300">{item.owner_label}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Scrolling Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#031D2A] px-6 py-3 text-xs text-slate-300 lg:px-10">
        <span>
          กรุณาดูแลสัตว์เลี้ยงในสายจูงหรือกรงใส่สัตว์ตลอดเวลาที่รอรับบริการ
        </span>
        <span className="font-semibold text-teal-300">
          {clinic.phone ? `โทร. ${clinic.phone} · ` : ""}Zervy Vet Smart Queue
        </span>
      </footer>
    </div>
  );
}

export default function QueueTvPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#02141E] text-white">
          กำลังโหลดกระดานคิว...
        </div>
      }
    >
      <QueueTvContent />
    </Suspense>
  );
}
