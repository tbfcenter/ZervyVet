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

export default function PrivacyPolicyPage() {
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
      titleTh="นโยบายความเป็นส่วนตัว (Privacy Policy)"
      titleEn="Privacy Policy (Thailand PDPA)"
      subtitleTh="การเก็บรวบรวม ใช้ เปิดเผย และคุ้มครองข้อมูลส่วนบุคคลตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562"
      subtitleEn="How we collect, use, disclose, and protect personal data under Thailand's Personal Data Protection Act (PDPA)."
      updatedAtTh="อัปเดตล่าสุด: ธันวาคม 2569"
      updatedAtEn="Last updated: December 2026"
    >
      {lang === "th" ? (
        <article className="space-y-6 text-sm leading-relaxed text-[#334155]">
          <section>
            <h2 className="text-base font-bold text-[#042130]">1. ข้อมูลส่วนบุคคลที่เราเก็บรวบรวม</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>ข้อมูลผู้ปกครองสัตว์เลี้ยง: ชื่อ-นามสกุล, เบอร์โทรศัพท์, LINE ID/WhatsApp, ที่อยู่ และเลขประจำตัวผู้เสียภาษี 13 หลัก (เฉพาะกรณีขอใบกำกับภาษีเต็มรูป)</li>
              <li>ข้อมูลสัตว์เลี้ยงและการรักษา: ชื่อ, ชนิด, สายพันธุ์, น้ำหนัก, ประวัติแพ้ยา, เวชระเบียน, ผลแล็บ, ภาพ X-Ray, ประวัติวัคซีน และลายเซ็นบนใบยินยอมการรักษา</li>
              <li>ข้อมูลบุคลากรคลินิก: ชื่อผู้ใช้, บทบาทการทำงาน, ลายเซ็นและเลขใบประกอบวิชาชีพสัตวแพทย์ (กรณีลงนามรับรองวัคซีน)</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">2. วัตถุประสงค์ในการใช้ข้อมูล</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>จัดทำคิวตรวจ จองคิวออนไลน์ ยืนยันและเลื่อนนัดหมาย</li>
              <li>ให้บริการตรวจรักษา ออกสมุดวัคซีนดิจิทัล และติดตามอาการหลังการรักษา</li>
              <li>ออกใบเสร็จรับเงิน ใบกำกับภาษี และจัดทำรายงานภาษีตามกฎหมายสรรพากร</li>
              <li>ส่งการแจ้งเตือนนัดหมายและวัคซีนครบกำหนดผ่านช่องทางที่เจ้าของสัตว์ให้ไว้</li>
              <li>รักษาความปลอดภัยของระบบ บันทึกประวัติการใช้งาน (Audit Log) และป้องกันการใช้งานในทางมิชอบ</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">3. การเปิดเผยข้อมูลต่อผู้ให้บริการภายนอก</h2>
            <p className="mt-2">
              ระบบจะไม่นำข้อมูลไปจำหน่ายแก่บุคคลภายนอก การเปิดเผยจะเกิดขึ้นเท่าที่จำเป็นต่อการให้บริการเท่านั้น ได้แก่ ผู้ให้บริการโครงสร้างพื้นฐานฐานข้อมูลและเซิร์ฟเวอร์ (Supabase, Cloudflare), ระบบส่งข้อความแจ้งเตือน (LINE Messaging API เมื่อคลินิกเปิดใช้งาน) และผู้ให้บริการ AI สำหรับช่วยร่างบันทึกการตรวจ (เมื่อคลินิกเปิดใช้งานเท่านั้น)
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">4. ระยะเวลาการจัดเก็บข้อมูล</h2>
            <p className="mt-2">
              คลินิกจะจัดเก็บข้อมูลเท่าที่จำเป็นตามวัตถุประสงค์ข้างต้น หรือตามระยะเวลาที่กฎหมายกำหนด เช่น เอกสารใบกำกับภาษีและบัญชีไม่น้อยกว่า 5 ปีตามประมวลรัษฎากร และเวชระเบียนตามข้อกำหนดวิชาชีพสัตวแพทย์ เมื่อพ้นระยะเวลาดังกล่าวข้อมูลจะถูกลบหรือทำให้ไม่สามารถระบุตัวบุคคลได้
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">5. มาตรการรักษาความปลอดภัย</h2>
            <p className="mt-2">
              ระบบใช้การเข้ารหัสการเชื่อมต่อ (HTTPS/TLS), การแยกสิทธิ์การเข้าถึงตามบทบาท (RBAC + Row Level Security), การยืนยันตัวตนด้วยโทเค็นสำหรับสมุดวัคซีนดิจิทัล, และการบันทึกประวัติการแก้ไขข้อมูลสำคัญเพื่อป้องกันการเข้าถึงโดยไม่ได้รับอนุญาต
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">6. สิทธิของเจ้าของข้อมูลส่วนบุคคล</h2>
            <p className="mt-2">
              ท่านมีสิทธิขอเข้าถึง ขอรับสำเนา ขอแก้ไขให้ถูกต้อง ขอลบหรือระงับการใช้ข้อมูล และถอนความยินยอมได้ผ่านหน้า{" "}
              <Link href="/dsr" className="font-semibold text-[#0F766E] underline">
                แบบฟอร์มคำขอใช้สิทธิข้อมูล (DSR)
              </Link>{" "}
              ทั้งนี้คำขอลบข้อมูลอาจมีข้อยกเว้นตามกฎหมายภาษีและเวชระเบียน
            </p>
          </section>

          <section className="rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-4 text-xs text-[#535862]">
            <p className="font-bold text-[#042130]">ช่องทางติดต่อผู้ควบคุมข้อมูล</p>
            <p className="mt-1">
              {brand.clinic_name}
              {brand.address ? ` · ${brand.address}` : ""}
              {brand.phone ? ` · โทร. ${brand.phone}` : ""}
            </p>
            <p className="mt-1">
              หมายเหตุ: เอกสารฉบับนี้เป็นโครงร่างมาตรฐานสำหรับระบบคลินิก ก่อนใช้ในสัญญาระดับองค์กรควรให้ที่ปรึกษากฎหมายหรือ DPO ของคลินิกตรวจทานเพิ่มเติม
            </p>
          </section>
        </article>
      ) : (
        <article className="space-y-6 text-sm leading-relaxed text-[#334155]">
          <section>
            <h2 className="text-base font-bold text-[#042130]">1. Personal Data We Collect</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Pet owners: full name, phone number, LINE/WhatsApp ID, address, and 13-digit Tax ID (only when requesting a full tax invoice).</li>
              <li>Pets and clinical records: pet name, species, breed, weight, allergy notes, SOAP records, lab/X-ray attachments, vaccine records, and signed consent forms.</li>
              <li>Clinic staff: login username, role, professional license number, and digital signature for vaccine certification.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">2. Purpose of Processing</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Scheduling, confirming, and rescheduling clinic visits and online bookings.</li>
              <li>Providing veterinary care, digital vaccine passports, and follow-up reminders.</li>
              <li>Issuing receipts, tax invoices, and statutory tax filings under Thai law.</li>
              <li>Maintaining system security, audit logs, and spam/fraud prevention.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">3. Data Sharing & Processors</h2>
            <p className="mt-2">
              We do not sell personal data. Necessary processing may involve trusted infrastructure providers (Supabase for database/storage, Cloudflare for hosting/edge security), LINE Messaging API (when enabled by the clinic), and optional AI drafting APIs (only when enabled by the clinic).
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">4. Retention Period</h2>
            <p className="mt-2">
              Data is retained only as long as necessary for the stated purposes or as required by Thai law (for example, tax invoices and accounting documents for at least 5 years under the Revenue Code, and veterinary records under applicable professional guidelines).
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-[#042130]">5. Your Rights (DSR)</h2>
            <p className="mt-2">
              You may request access, a copy, correction, erasure, restriction, or withdrawal of consent via our{" "}
              <Link href="/dsr" className="font-semibold text-[#0F766E] underline">
                Data Subject Request (DSR) Form
              </Link>
              . Erasure requests remain subject to statutory tax and medical retention duties.
            </p>
          </section>

          <section className="rounded-xl border border-[#E5E5E5] bg-[#F8FAFC] p-4 text-xs text-[#535862]">
            <p className="font-bold text-[#042130]">Data Controller Contact</p>
            <p className="mt-1">
              {brand.clinic_name}
              {brand.address ? ` · ${brand.address}` : ""}
              {brand.phone ? ` · Tel. ${brand.phone}` : ""}
            </p>
            <p className="mt-1">
              Note: This policy serves as an operational template and should be reviewed by qualified legal counsel or your clinic DPO for enterprise agreements.
            </p>
          </section>
        </article>
      )}
    </LegalPageShell>
  );
}
