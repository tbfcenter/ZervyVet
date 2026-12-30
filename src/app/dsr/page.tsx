"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Info, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { fetchPublicClinicBrand, type PublicClinicBrand } from "@/lib/public-brand";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DsrRequestType } from "@/types/database";

const DEFAULT_BRAND: PublicClinicBrand = {
  clinic_name: "Zervy Vet",
  logo_url: null,
  phone: null,
  address: null,
};

const REQUEST_OPTIONS: Array<{
  value: DsrRequestType;
  th: string;
  en: string;
}> = [
  { value: "access", th: "ขอเข้าถึง / ขอสำเนาข้อมูลส่วนบุคคล", en: "Access / Request a copy of my data" },
  { value: "rectify", th: "ขอแก้ไขข้อมูลให้ถูกต้องและเป็นปัจจุบัน", en: "Rectify / Update inaccurate data" },
  { value: "erase", th: "ขอลบหรือทำลายข้อมูลส่วนบุคคล", en: "Erase / Delete personal data" },
  { value: "restrict", th: "ขอระงับการใช้ข้อมูลชั่วคราว", en: "Restrict processing" },
  { value: "withdraw_consent", th: "ขอถอนความยินยอม (เช่น ข้อความแจ้งเตือน)", en: "Withdraw consent" },
  { value: "portability", th: "ขอรับข้อมูลในรูปแบบที่ส่งต่อได้", en: "Data portability" },
];

export default function DsrPage() {
  const [lang, setLang] = useState<"th" | "en">("th");
  const [brand, setBrand] = useState<PublicClinicBrand>(DEFAULT_BRAND);

  const [requestType, setRequestType] = useState<DsrRequestType>("access");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [petHnCode, setPetHnCode] = useState("");
  const [details, setDetails] = useState("");
  const [websiteHp, setWebsiteHp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    void fetchPublicClinicBrand(supabase).then(setBrand);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim() || !details.trim()) {
      toast.error(
        lang === "th"
          ? "กรุณากรอกชื่อ เบอร์โทร และรายละเอียดคำขอ"
          : "Please complete your name, phone number, and request details."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/dsr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_type: requestType,
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          pet_hn_code: petHnCode.trim() || null,
          details: details.trim(),
          website: websiteHp,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        refCode?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "ส่งคำขอไม่สำเร็จ");
      }
      setSubmittedRef(json.refCode || "DSR-RECEIVED");
      toast.success(
        lang === "th"
          ? "ส่งคำขอใช้สิทธิข้อมูลเรียบร้อยแล้ว"
          : "Your data request has been submitted."
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : lang === "th"
          ? "ส่งคำขอไม่สำเร็จ"
          : "Failed to submit request"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <LegalPageShell
      brand={brand}
      lang={lang}
      onToggleLang={() => setLang((v) => (v === "th" ? "en" : "th"))}
      titleTh="แบบฟอร์มคำขอใช้สิทธิข้อมูลส่วนบุคคล (DSR)"
      titleEn="Data Subject Request (DSR)"
      subtitleTh="ยื่นคำขอตามสิทธิภายใต้ พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล (PDPA) คลินิกจะดำเนินการภายใน 30 วัน"
      subtitleEn="Submit a request under Thailand PDPA. Requests are reviewed and processed within 30 days."
      updatedAtTh="คุ้มครองข้อมูลส่วนบุคคล · มาตรฐาน PDPA"
      updatedAtEn="Personal Data Protection · PDPA Compliance"
    >
      {submittedRef ? (
        <div className="space-y-4 py-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="text-lg font-bold text-[#042130]">
            {lang === "th" ? "ได้รับคำขอของคุณเรียบร้อยแล้ว" : "Request Received"}
          </h2>
          <p className="text-sm text-[#535862]">
            {lang === "th"
              ? "กรุณาเก็บรหัสอ้างอิงนี้ไว้สำหรับติดตามสถานะกับทางคลินิก:"
              : "Please keep this reference code for tracking your request:"}
          </p>
          <p className="inline-block rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 font-mono text-base font-bold text-[#0F766E]">
            {submittedRef}
          </p>
          <p className="text-xs text-[#666666]">
            {lang === "th"
              ? "เจ้าหน้าที่จะติดต่อกลับเพื่อยืนยันตัวตนก่อนดำเนินการ และจะแจ้งผลภายใน 30 วันตามที่กฎหมายกำหนด"
              : "Our team will verify your identity before processing and respond within 30 days."}
          </p>
          <div className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSubmittedRef(null);
                setDetails("");
              }}
            >
              {lang === "th" ? "ส่งคำขออื่นเพิ่มเติม" : "Submit another request"}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Honeypot */}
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

          <div className="flex items-start gap-2.5 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-3.5 text-xs text-[#0F766E]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-relaxed">
              {lang === "th"
                ? "ข้อยกเว้นตามกฎหมาย: ข้อมูลใบกำกับภาษี เอกสารบัญชี (อายุเก็บอย่างน้อย 5 ปี) และเวชระเบียนสัตว์เลี้ยงที่กฎหมายกำหนด ไม่สามารถลบทันทีได้ แม้จะมีการขอลบข้อมูล"
                : "Legal exception: Tax invoices, accounting documents (5-year statutory retention), and mandatory veterinary medical records cannot be erased immediately."}
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
              {lang === "th" ? "ประเภทคำขอ *" : "Request Type *"}
            </label>
            <select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as DsrRequestType)}
              className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
            >
              {REQUEST_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {lang === "th" ? opt.th : opt.en}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
                {lang === "th" ? "ชื่อ-นามสกุลผู้ยื่นคำขอ *" : "Full Name *"}
              </label>
              <Input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={lang === "th" ? "ชื่อ-นามสกุลจริง" : "Your full name"}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
                {lang === "th" ? "เบอร์โทรศัพท์ที่ลงทะเบียน *" : "Registered Phone Number *"}
              </label>
              <Input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08x-xxx-xxxx"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
                {lang === "th" ? "อีเมลติดต่อกลับ (ไม่บังคับ)" : "Email (Optional)"}
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
                {lang === "th" ? "รหัสสัตว์เลี้ยง HN (ถ้ามี)" : "Pet HN Code (Optional)"}
              </label>
              <Input
                value={petHnCode}
                onChange={(e) => setPetHnCode(e.target.value)}
                placeholder="HN-0001"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#042130]">
              {lang === "th" ? "รายละเอียดคำขอ *" : "Request Details *"}
            </label>
            <textarea
              required
              rows={4}
              maxLength={1500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder={
                lang === "th"
                  ? "ระบุข้อมูลที่ต้องการขอเข้าถึง แก้ไข ลบ หรือถอนความยินยอม"
                  : "Describe the data you wish to access, update, delete, or restrict."
              }
              className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#101314] placeholder:text-[#666666] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E5E5] pt-4">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#535862]">
              <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
              {lang === "th"
                ? "ข้อมูลในแบบฟอร์มนี้ใช้เพื่อตรวจสอบและตอบกลับคำขอเท่านั้น"
                : "Used solely to verify and fulfill your request."}
            </span>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? lang === "th"
                  ? "กำลังส่งคำขอ..."
                  : "Submitting..."
                : lang === "th"
                ? "ส่งคำขอใช้สิทธิข้อมูล"
                : "Submit Request"}
            </Button>
          </div>
        </form>
      )}
    </LegalPageShell>
  );
}
