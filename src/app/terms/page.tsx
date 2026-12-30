"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase";
import { fetchPublicClinicBrand, type PublicClinicBrand } from "@/lib/public-brand";
import { LegalPageShell } from "@/components/legal/legal-page-shell";

const DEFAULT_BRAND: PublicClinicBrand = {
  clinic_name: "Zervy Vet",
  logo_url: null,
  phone: null,
  address: null,
};

export default function TermsPage() {
  const [lang, setLang] = useState<"th" | "en">("th");
  const [brand, setBrand] = useState<PublicClinicBrand>(DEFAULT_BRAND);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    void fetchPublicClinicBrand(supabase).then(setBrand);
  }, []);

  return (
    <LegalPageShell
      brand={brand}
      lang={lang}
      onToggleLang={() => setLang((v) => (v === "th" ? "en" : "th"))}
      titleTh="ข้อกำหนดและเงื่อนไขการใช้งาน (Terms & Conditions)"
      titleEn="Terms & Conditions"
      subtitleTh="เงื่อนไขการใช้ระบบจองคิวออนไลน์ สมุดวัคซีนดิจิทัล และแพลตฟอร์มบริหารคลินิก Zervy Vet"
      subtitleEn="Terms governing online booking, digital vaccine passports, and the Zervy Vet clinic management platform."
      updatedAtTh="อัปเดตล่าสุด: ธันวาคม 2569"
      updatedAtEn="Last updated: December 2026"
    >
      {lang === "th" ? (
        <article className="space-y-6 text-sm leading-relaxed text-[#334155]">
          <section>
            <h2 className="text-base font-bold text-[#042130]">1. ขอบเขตการให้บริการ</h2>
            <p className="mt-2">
              แพลตฟอร์ม Zervy Vet ให้บริการระบบบริหารจัดการคลินิกสัตว์ นัดหมายออนไลน์ สมุดวัคซีนดิจิทัล และงานเอกสารภาษีสำหรับคลินิกและผู้ปกครองสัตว์เลี้ยง การเข้าใช้งานระบบถือว่าท่านยอมรับข้อกำหนดฉบับนี้
            </p>
          </section>

          <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="text-base font-bold text-amber-900">
              2. ข้อจำกัดความรับผิดทางการแพทย์และเครื่องมือ AI
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-amber-950">
              <li>ฟีเจอร์ <strong>AI ร่าง SOAP</strong>, <strong>การแจ้งเตือนยาตีกัน/ข้อห้ามตามชนิดสัตว์</strong>, <strong>เครื่องคำนวณโดส mg/kg</strong> และ <strong>การคำนวณค่าหัวใจ VHS</strong> เป็นเพียงเครื่องมือช่วยอำนวยความสะดวกเท่านั้น</li>
              <li>สัตวแพทย์ผู้ทำการรักษาเป็นผู้มีหน้าที่ตรวจสอบความถูกต้องและรับผิดชอบต่อการวินิจฉัยและการสั่งจ่ายยาขั้นสุดท้ายทุกกรณี</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">3. การจองคิวออนไลน์</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>คำขอจองคิวผ่านหน้าเว็บจะสมบูรณ์เมื่อคลินิกตรวจสอบและยืนยันสถานะแล้ว</li>
              <li>กรุณากรอกชื่อและเบอร์โทรศัพท์ที่ติดต่อได้จริง คลินิกขอสงวนสิทธิ์เลื่อนหรือยกเลิกคิวในกรณีฉุกเฉินทางการแพทย์หรือข้อมูลไม่ครบถ้วน</li>
              <li>ระบบมีมาตรการจำกัดอัตราการส่งคำขอเพื่อป้องกันสแปมและการจองคิวซ้ำซ้อน</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">4. สมุดวัคซีนดิจิทัลและการเก็บรักษาลิงก์</h2>
            <p className="mt-2">
              ลิงก์สมุดวัคซีนดิจิทัล (<code>/portal/[hn]?k=...</code>) ใช้รหัสผ่านเฉพาะตัวสัตว์เลี้ยง ผู้ปกครองควรเก็บรักษาลิงก์และ QR Code ไว้เป็นส่วนตัว และแจ้งคลินิกทันทีหากต้องการออกรหัสเข้าถึงใหม่
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">5. ความปลอดภัยบัญชีและการใช้งานที่ต้องห้าม</h2>
            <p className="mt-2">
              ห้ามใช้บัญชีร่วมกันโดยไม่จำเป็น ห้ามพยายามเจาะระบบ ทดสอบช่องโหว่ หรือส่งคำขอปริมาณผิดปกติไปยัง API ของระบบ คลินิกและผู้ดูแลระบบมีสิทธิ์ระงับบัญชีหรือ IP ที่ฝ่าฝืนเงื่อนไขทันที
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">6. ข้อมูลส่วนบุคคลและการเปลี่ยนแปลงเงื่อนไข</h2>
            <p className="mt-2">
              การประมวลผลข้อมูลส่วนบุคคลเป็นไปตาม{" "}
              <Link href="/privacy" className="font-semibold text-[#0F766E] underline">
                นโยบายความเป็นส่วนตัว
              </Link>{" "}
              และท่านสามารถยื่นคำขอใช้สิทธิได้ผ่าน{" "}
              <Link href="/dsr" className="font-semibold text-[#0F766E] underline">
                หน้า DSR
              </Link>{" "}
              เราอาจปรับปรุงข้อกำหนดนี้ตามความเหมาะสมและจะแสดงวันที่อัปเดตล่าสุดไว้ด้านบนของหน้า
            </p>
          </section>
        </article>
      ) : (
        <article className="space-y-6 text-sm leading-relaxed text-[#334155]">
          <section>
            <h2 className="text-base font-bold text-[#042130]">1. Scope of Service</h2>
            <p className="mt-2">
              Zervy Vet provides veterinary clinic management, online booking, digital vaccine passports, and accounting document tools. By accessing this platform, you agree to these Terms & Conditions.
            </p>
          </section>

          <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="text-base font-bold text-amber-900">
              2. Clinical, AI & Diagnostic Tool Disclaimer
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-amber-950">
              <li><strong>AI SOAP drafting</strong>, <strong>drug safety alerts</strong>, <strong>mg/kg dose calculators</strong>, and <strong>VHS heart scoring</strong> are assistive tools only.</li>
              <li>Licensed veterinarians remain solely responsible for verifying all clinical measurements, diagnoses, and prescriptions.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">3. Online Booking Terms</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Online booking requests are confirmed only after clinic review and approval.</li>
              <li>The clinic reserves the right to reschedule appointments in medical emergencies or when contact information cannot be verified.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">4. Digital Vaccine Passport Links</h2>
            <p className="mt-2">
              Digital passport links (<code>/portal/[hn]?k=...</code>) include an access token. Owners should keep their link and QR code private and notify the clinic if a link needs to be rotated.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">5. Acceptable Use & Security</h2>
            <p className="mt-2">
              Unauthorized access attempts, automated abuse, or bypassing rate limits are strictly prohibited. Accounts or IPs violating these terms may be suspended.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">6. Privacy & Updates</h2>
            <p className="mt-2">
              Personal data is governed by our{" "}
              <Link href="/privacy" className="font-semibold text-[#0F766E] underline">
                Privacy Policy
              </Link>
              . To exercise your PDPA rights, submit a request on our{" "}
              <Link href="/dsr" className="font-semibold text-[#0F766E] underline">
                DSR page
              </Link>
              .
            </p>
          </section>
        </article>
      )}
    </LegalPageShell>
  );
}
