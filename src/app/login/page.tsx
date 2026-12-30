"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import {
  getSupabaseClient,
  isDemoModeActive,
  isRealSupabaseConfigured,
} from "@/lib/supabase";
import { setDemoModeEnabled } from "@/lib/demo-supabase";
import { usernameToAuthEmail } from "@/lib/auth-username";
import { fetchPublicClinicBrand } from "@/lib/public-brand";
import { LegalLinks } from "@/components/legal/legal-footer";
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loginShake, setLoginShake] = useState(false);
  const [checkingSession, setCheckingSession] = useState(realDb);
  const [minSplashDone, setMinSplashDone] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMinSplashDone(true), 220);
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
      const publicBrand = await fetchPublicClinicBrand(supabase);
      setBrand({
        clinic_name: publicBrand.clinic_name,
        logo_url: publicBrand.logo_url,
        phone: publicBrand.phone,
      });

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
    setErrorMessage(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes("invalid login credentials")) {
          throw new Error("ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง");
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
      const msg = err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ";
      setErrorMessage(msg);
      setLoginShake(true);
      window.setTimeout(() => setLoginShake(false), 300);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (checkingSession || !minSplashDone) {
    return <ZervySplashLoader message="กำลังตรวจสอบสิทธิ์เข้าใช้งาน..." />;
  }

  const hasCustomClinic =
    Boolean(brand.clinic_name) && brand.clinic_name !== "Zervy Vet";

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Architectural Top Bar */}
      <header className="border-b border-[#E5E5EA] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[7px] border border-[#042130]/10 bg-[#042130]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/zervy-logo.jpg"
                alt="Zervy Vet"
                className="h-full w-full object-cover"
              />
            </div>
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-[#042130]">
              Zervy Vet
            </span>
            <span
              aria-hidden="true"
              className="hidden h-3.5 w-px bg-[#D2D2D7] sm:block"
            />
            <span className="hidden truncate text-xs text-[#6E6E73] sm:inline">
              ระบบบริหารจัดการคลินิกและโรงพยาบาลสัตว์
            </span>
          </div>

          <Link
            href="/book"
            className="shrink-0 text-xs font-medium text-[#0F766E] transition-colors hover:text-[#042130]"
          >
            <span className="sm:hidden">จองคิวออนไลน์</span>
            <span className="hidden sm:inline">
              สำหรับเจ้าของสัตว์เลี้ยง: จองคิวออนไลน์
            </span>
          </Link>
        </div>
      </header>

      {/* Centered Sign-In Workspace */}
      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:py-16">
        <div
          className={`sf-enter w-full max-w-[400px] rounded-[18px] border border-[#E5E5EA] bg-white px-7 py-8 shadow-[0_2px_12px_rgba(4,33,48,0.04)] sm:px-9 sm:py-10 ${
            loginShake ? "sf-shake" : ""
          }`}
        >
          {/* Identity Header */}
          <div className="mb-7 flex flex-col items-center text-center">
            {brand.logo_url ? (
              <div className="mb-4 flex h-14 w-14 items-center justify-center overflow-hidden rounded-[14px] border border-[#E5E5EA] bg-white p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={brand.logo_url}
                  alt={brand.clinic_name}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : (
              <div className="mb-4 flex h-14 w-14 items-center justify-center overflow-hidden rounded-[14px] border border-[#042130]/10 bg-[#042130]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/zervy-logo.jpg"
                  alt="Zervy Vet"
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-[#042130]">
              ลงชื่อเข้าใช้งาน
            </h1>

            {hasCustomClinic ? (
              <div className="mt-1.5 space-y-0.5">
                <p className="text-[13px] font-medium text-[#1D1D1F]">
                  {brand.clinic_name}
                </p>
                <p className="text-xs text-[#6E6E73]">
                  สำหรับสัตวแพทย์และบุคลากรคลินิก
                </p>
              </div>
            ) : (
              <p className="mt-1.5 text-[13px] text-[#6E6E73]">
                สำหรับสัตวแพทย์และบุคลากรคลินิก
              </p>
            )}
          </div>

          {!realDb && (
            <div className="mb-6 rounded-[12px] border border-[#D2D2D7] bg-[#F5F5F7] p-4 text-xs text-[#515154]">
              <p className="font-semibold text-[#042130]">
                {demoMode
                  ? "กำลังใช้งานโหมดทดลอง"
                  : "ยังไม่ได้เชื่อมต่อฐานข้อมูลจริง"}
              </p>
              <p className="mt-1 leading-relaxed">
                สามารถเข้าทดสอบระบบด้วยข้อมูลจำลองได้ทันทีโดยไม่ต้องลงชื่อเข้าใช้
              </p>
              <button
                type="button"
                onClick={() => {
                  setDemoModeEnabled(true);
                  router.replace("/");
                }}
                className="mt-3 flex h-10 w-full items-center justify-center rounded-[10px] bg-[#0F766E] px-4 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
              >
                เข้าใช้งานโหมดทดลอง
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#991B1B]"
            >
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="mb-1.5 block text-[13px] font-medium text-[#1D1D1F]"
              >
                ชื่อผู้ใช้งาน
              </label>
              <input
                id="login-username"
                type="text"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="กรอกชื่อผู้ใช้งาน"
                className="h-11 w-full rounded-[10px] border border-[#D2D2D7] bg-white px-3.5 text-[14px] text-[#1D1D1F] placeholder:text-[#86868B] transition-colors focus:border-[#042130] focus:outline-none focus:ring-3 focus:ring-[#0D9488]/12"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-[13px] font-medium text-[#1D1D1F]"
              >
                รหัสผ่าน
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="กรอกรหัสผ่าน"
                  className="h-11 w-full rounded-[10px] border border-[#D2D2D7] bg-white pl-3.5 pr-11 text-[14px] text-[#1D1D1F] placeholder:text-[#86868B] transition-colors focus:border-[#042130] focus:outline-none focus:ring-3 focus:ring-[#0D9488]/12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[7px] text-[#6E6E73] transition-colors hover:bg-[#F5F5F7] hover:text-[#1D1D1F]"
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
              <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-[#515154]">
                <input
                  type="checkbox"
                  checked={rememberUsername}
                  onChange={(e) => setRememberUsername(e.target.checked)}
                  className="h-4 w-4 rounded border-[#C7C7CC] accent-[#042130]"
                />
                <span>จดจำชื่อผู้ใช้งาน</span>
              </label>
            </div>

            <div className="pt-1.5">
              <button
                type="submit"
                disabled={submitting || !realDb}
                className="flex h-11 w-full items-center justify-center rounded-[10px] bg-[#042130] px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#093247] active:bg-[#031824] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "กำลังตรวจสอบสิทธิ์..." : "เข้าสู่ระบบ"}
              </button>
            </div>
          </form>
        </div>
      </main>

      {/* Institutional Utility Footer */}
      <footer className="border-t border-[#E5E5EA] bg-[#F5F5F7]">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-5 py-4 text-xs text-[#6E6E73] sm:flex-row sm:px-8">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <span className="font-medium text-[#1D1D1F]">Zervy Vet</span>
            {brand.phone && (
              <>
                <span aria-hidden="true" className="text-[#C7C7CC]">
                  ·
                </span>
                <span>คลินิกโทร. {brand.phone}</span>
              </>
            )}
            <span aria-hidden="true" className="hidden text-[#C7C7CC] sm:inline">
              ·
            </span>
            <LegalLinks
              lang="th"
              linkClassName="hover:text-[#0F766E]"
              separatorClassName="text-[#C7C7CC]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
            <span>ฝ่ายดูแลระบบ:</span>
            <a
              href="https://line.me/R/ti/p/@454mnupe"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#0F766E] underline-offset-4 transition-colors hover:text-[#042130] hover:underline"
            >
              แชท LINE
            </a>
            <span aria-hidden="true" className="text-[#C7C7CC]">
              ·
            </span>
            <a
              href="tel:0924096447"
              className="font-medium tabular-nums text-[#1D1D1F] underline-offset-4 transition-colors hover:text-[#0F766E] hover:underline"
            >
              092-409-6447
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
