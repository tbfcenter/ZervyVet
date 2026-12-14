"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarCheck,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  Phone,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  getSupabaseClient,
  isDemoModeActive,
  isRealSupabaseConfigured,
} from "@/lib/supabase";
import { setDemoModeEnabled } from "@/lib/demo-supabase";
import { usernameToAuthEmail } from "@/lib/auth-username";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ZervySplashLoader } from "@/components/ui/zervy-splash-loader";

interface ClinicBrand {
  clinic_name: string;
  logo_url: string | null;
  phone: string | null;
}

const REMEMBER_USER_KEY = "zervy_vet_remembered_username";

export default function LoginPage() {
  const router = useRouter();
  const realDb = isRealSupabaseConfigured();
  const demoMode = isDemoModeActive();

  const [brand, setBrand] = useState<ClinicBrand>({
    clinic_name: "Zervy Vet",
    logo_url: null,
    phone: null,
  });

  const [username, setUsername] = useState("");
  const [rememberUsername, setRememberUsername] = useState(true);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginShake, setLoginShake] = useState(false);
  const [checkingSession, setCheckingSession] = useState(realDb);
  const [minSplashDone, setMinSplashDone] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMinSplashDone(true), 950);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem(REMEMBER_USER_KEY);
      if (saved) {
        setUsername(saved);
        setRememberUsername(true);
      }
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setCheckingSession(false);
      return;
    }

    void (async () => {
      const { data: setRow } = await supabase
        .from("clinic_settings")
        .select("clinic_name, logo_url, phone")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (setRow) {
        setBrand({
          clinic_name: setRow.clinic_name || "Zervy Vet",
          logo_url: (setRow as { logo_url?: string | null }).logo_url ?? null,
          phone: setRow.phone ?? null,
        });
      }

      if (realDb) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          router.replace("/");
          return;
        }
      }
      setCheckingSession(false);
    })();
  }, [realDb, router]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const authEmail = usernameToAuthEmail(username);
    if (!supabase || !authEmail || !password) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes("invalid login credentials")) {
          throw new Error("ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง");
        }
        throw new Error(error.message);
      }

      if (typeof window !== "undefined") {
        if (rememberUsername) {
          window.localStorage.setItem(REMEMBER_USER_KEY, username.trim());
        } else {
          window.localStorage.removeItem(REMEMBER_USER_KEY);
        }
      }

      toast.success(`เข้าสู่ระบบสำเร็จ (${username.trim()})`);
      router.replace("/");
    } catch (err) {
      setLoginShake(true);
      window.setTimeout(() => setLoginShake(false), 300);
      toast.error(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  }

  if (checkingSession || !minSplashDone) {
    return <ZervySplashLoader message="กำลังตรวจสอบสิทธิ์เข้าใช้งาน..." />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F9FA] lg:flex-row">
      {/* Left Brand Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-[#042130] px-5 py-5 text-white lg:w-[44%] lg:p-12">
        {/* Architectural 45° Teal Brand Accent (Desktop, echoing Zervy cover banner) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 top-0 hidden h-full w-28 -skew-x-12 bg-[#0D9488]/15 lg:block"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 top-0 hidden h-full w-16 -skew-x-12 bg-[#0F766E]/30 lg:block"
        />

        <div className="hidden lg:block" />

        {/* Mobile Compact Header + Desktop Centered Brand Lockup */}
        <div className="sf-enter relative z-10 flex items-center justify-between gap-3 lg:my-0 lg:flex-col lg:text-center">
          <div className="flex items-center gap-3 lg:flex-col lg:gap-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#042130] shadow-lg lg:h-28 lg:w-28 lg:rounded-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/zervy-logo.jpg"
                alt="Zervy Vet"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="lg:mt-6">
              <h1 className="text-lg font-bold leading-snug tracking-tight sm:text-xl lg:text-3xl">
                Zervy Vet
              </h1>
              <p className="text-xs text-[#CBD5E1] lg:mt-2 lg:max-w-sm lg:text-sm">
                ระบบบริหารจัดการคลินิกรักษาสัตว์
              </p>
            </div>
          </div>

          <Link
            href="/book"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#0D9488]/50 bg-[#0D9488]/20 px-3 py-1.5 text-xs font-semibold text-[#5EEAD4] hover:bg-[#0D9488]/30 lg:hidden"
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            จองคิว
          </Link>

          {(brand.logo_url || (brand.clinic_name && brand.clinic_name !== "Zervy Vet")) && (
            <div className="mt-6 hidden items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-left lg:inline-flex">
              {brand.logo_url && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={brand.logo_url}
                    alt={brand.clinic_name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#5EEAD4]">
                  คลินิกที่ใช้งาน
                </p>
                <p className="truncate text-xs font-semibold text-white">
                  {brand.clinic_name}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="relative z-10 hidden flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-xs text-[#94A3B8] lg:flex">
          <span>{brand.phone ? `โทร. ${brand.phone}` : "สำหรับบุคลากรคลินิก"}</span>
          <Link
            href="/book"
            className="inline-flex items-center gap-1.5 font-semibold text-[#5EEAD4] hover:text-white"
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            หน้าจองคิวสำหรับลูกค้า
          </Link>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div
          className={`sf-card sf-enter sf-enter-delay w-full max-w-md rounded-2xl bg-white p-7 sm:p-8 ${
            loginShake ? "sf-shake" : ""
          }`}
        >
          <div className="mb-6">
            <h2 className="text-xl font-bold text-[#042130]">เข้าสู่ระบบ</h2>
            <p className="mt-1 text-xs text-[#535862]">
              ลงชื่อเข้าใช้งานระบบคลินิก
            </p>
          </div>

          {!realDb && (
            <div className="mb-5 rounded-xl border border-[#99F6E4] bg-[#F6F9FA] p-4 text-xs text-[#535862]">
              <p className="font-semibold text-[#042130]">
                {demoMode ? "กำลังใช้งานโหมดทดลอง" : "ยังไม่ได้เชื่อมต่อฐานข้อมูลจริง"}
              </p>
              <p className="mt-1">
                สามารถเข้าทดสอบระบบด้วยข้อมูลจำลองได้ทันทีโดยไม่ต้องล็อกอิน
              </p>
              <Button
                type="button"
                className="mt-3 w-full"
                onClick={() => {
                  setDemoModeEnabled(true);
                  router.replace("/");
                }}
              >
                เข้าสู่ระบบโหมดทดลอง
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="mb-1.5 block text-xs font-semibold text-[#042130]"
              >
                ชื่อผู้ใช้งาน
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
                <Input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="กรอกชื่อผู้ใช้งาน"
                  className="pl-10"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold text-[#042130]"
              >
                รหัสผ่าน
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่าน"
                  className="pl-10 pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-[#535862]">
                <input
                  type="checkbox"
                  checked={rememberUsername}
                  onChange={(e) => setRememberUsername(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CCCCCC] accent-[#0D9488]"
                />
                <span>จดจำชื่อผู้ใช้งาน</span>
              </label>
            </div>

            <Button
              type="submit"
              disabled={submitting || !realDb}
              className="w-full"
            >
              {submitting ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบ"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-6 border-t border-[#E5E5E5] pt-4 text-center">
            <p className="text-[11px] text-[#666666]">
              พบปัญหาการเข้าใช้งาน? ติดต่อทีมงาน Zervy
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <a
                href="https://line.me/R/ti/p/@454mnupe"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[#99F6E4] bg-[#F0FDFA] px-3 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-[#CCFBF1]"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                แชท LINE
              </a>
              <a
                href="tel:0924096447"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#042130] transition-colors hover:bg-[#F6F9FA]"
              >
                <Phone className="h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                092-409-6447
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
