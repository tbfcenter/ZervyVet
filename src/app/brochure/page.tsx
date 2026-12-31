"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarCheck,
  Check,
  FileCheck2,
  MessageCircle,
  Package,
  Phone,
  Printer,
  Scissors,
  Stethoscope,
} from "lucide-react";
import { LegalLinks } from "@/components/legal/legal-footer";

type BillingCycle = "monthly" | "yearly";

const FEATURE_GROUPS = [
  {
    title: "งานหน้าเคาน์เตอร์และนัดหมายลูกค้า",
    summary: "รับลูกค้าไว ลดการรอคิว และรองรับทั้งลูกค้าคนไทยและชาวต่างชาติ",
    icon: CalendarCheck,
    items: [
      "ทะเบียนประวัติเจ้าของและสัตว์เลี้ยง ค้นหาได้ทันทีด้วยชื่อ เบอร์โทร หรือรหัสประจำตัวสัตว์",
      "ปฏิทินนัดหมายรายเดือน พร้อมหน้าจอทีวีเรียกคิวและเสียงเรียกภาษาไทยสำหรับห้องนั่งรอ",
      "หน้าจองคิวออนไลน์ 2 ภาษา (ไทย / อังกฤษ) แสดงจำนวนคิวว่างจริงแต่ละช่วงเวลา ลูกค้าเช็คสถานะยืนยันหรือเลื่อนคิวได้เอง",
      "เชื่อมต่อ LINE OA แจ้งเตือนนัดหมายและวันครบกำหนดวัคซีนอัตโนมัติ พร้อมสมุดวัคซีนดิจิทัลที่มีลายเซ็นหมอ เลขใบอนุญาต และรูปสติ๊กเกอร์ขวดวัคซีน",
    ],
  },
  {
    title: "ห้องตรวจคุณหมอและสัตว์ป่วยใน",
    summary: "ช่วยให้สัตวแพทย์ตรวจและสั่งจ่ายยาได้แม่นยำ ปลอดภัย และดูประวัติเดิมได้ในหน้าเดียว",
    icon: Stethoscope,
    items: [
      "บันทึกอาการ ผลตรวจร่างกาย การวินิจฉัย และดูประวัติการรักษาย้อนหลังพร้อมน้ำหนักเดิมได้ทันที พร้อมบันทึกร่างอัตโนมัติกันข้อมูลหายตอนเน็ตหลุด",
      "แถบสีแดงแจ้งเตือนประวัติแพ้ยาของสัตว์เลี้ยง และช่วยคำนวณขนาดยาตามน้ำหนักตัว",
      "ชุดรักษาสำเร็จรูปดึงรายการยาได้ในคลิกเดียว พิมพ์ฉลากยารวมทั้งใบในครั้งเดียว และให้เจ้าของเซ็นใบยินยอมการรักษา/ผ่าตัดบนจอแท็บเล็ต",
      "เก็บผลตรวจเลือดพร้อมค่าอ้างอิงแยกตามชนิดสัตว์ แสดงกราฟแนวโน้มย้อนหลัง และแนบภาพเอกซเรย์ในประวัติสัตว์ป่วย",
      "ตารางดูแลสัตว์ป่วยใน บันทึกการให้น้ำเกลือ เวลาป้อนยา และอัปเดตอาการรายวัน",
    ],
  },
  {
    title: "อาบน้ำ-ตัดขน และบริการฝากเลี้ยง",
    summary: "แยกคิวงานชัดเจน ไม่สับสน รู้สถานะน้องหมาน้องแมวทุกตัวแบบเรียลไทม์",
    icon: Scissors,
    items: [
      "บอร์ดติดตามคิวอาบน้ำ-ตัดขนทีละขั้นตอน ตั้งแต่รอคิว กำลังอาบ เป่าขน ไปจนถึงพร้อมรับกลับบ้าน เชื่อมขึ้นหน้าจอทีวีเรียกคิวทันที",
      "แยกงานที่เสร็จสิ้นแล้วออกจากหน้าคิวหลักอัตโนมัติ ช่วยให้ช่างและเคาน์เตอร์ดูงานได้ไม่งง",
      "จัดการห้องพักฝากเลี้ยง ระบุอาหารและของใช้ที่เจ้าของฝากไว้ พร้อมคิดค่าบริการตามจำนวนคืน",
    ],
  },
  {
    title: "หน้าร้านขายของ แพ็กเกจ และคลังยา",
    summary: "คิดเงินเร็ว รองรับขายปลีก-ส่ง แพ็กเกจเหมาล่วงหน้า และคุมสต็อกยาไม่ให้ขาดหรือหมดอายุ",
    icon: Package,
    items: [
      "หน้าขายหน้าร้านรองรับเครื่องสแกนบาร์โค้ด พักบิลระหว่างรอคิดเงิน ตั้งราคาขายปลีก/ขายส่ง และรับจ่ายผสมหลายช่องทาง (เงินสด + โอน QR + บัตร)",
      "ระบบแพ็กเกจ/คอร์สเติมล่วงหน้า (เช่น คอร์สอาบน้ำหรือฉีดวัคซีน) ตัดโควตาอัตโนมัติและตรวจสอบยอดคงเหลือได้ทันที",
      "พิมพ์ใบเสร็จ 80 มม. พร้อมคิวอาร์โค้ดรับโอนเงิน PromptPay คำนวณเงินทอน และบันทึกเงินมัดจำลูกค้า",
      "ตัดสต็อกยาและวัคซีนล็อตใกล้หมดอายุก่อนอัตโนมัติ คืนสต็อกทันทีเมื่อยกเลิกบิล พร้อมใบโอนสาขา A4 และส่งออกรายงานบัญชีรับ-จ่ายยาควบคุม (ข.ย.) เป็น Excel",
    ],
  },
  {
    title: "บัญชีและภาษีไทยครบถ้วน พร้อมส่งสรรพากร",
    summary: "ลดงานคีย์ซ้ำซ้อนสิ้นเดือน ส่งเอกสารให้สำนักงานบัญชีหรือยื่นภาษีได้ทันที",
    icon: FileCheck2,
    items: [
      "ออกใบกำกับภาษีเต็มรูปขนาด A4 (ต้นฉบับ/สำเนา พร้อมโลโก้คลินิก) และใบลดหนี้เมื่อยกเลิกหรือแก้ไขบิล",
      "รายงานภาษีขายและสรุปตัวเลขยื่นแบบ ภ.พ.30 ช่องต่อช่อง แยกภาษีซื้อและค่าใช้จ่ายทั่วไปออกจากกันชัดเจน",
      "บันทึกค่าใช้จ่ายทั่วไปในร้าน เช่น เงินเดือน ค่าเช่า ค่าน้ำ-ค่าไฟ เพื่อดูภาพรวมต้นทุนจริง",
      "ออกหนังสือรับรองหัก ณ ที่จ่าย 50 ทวิ (ภ.ง.ด.3 และ ภ.ง.ด.53) พร้อมส่งออกไฟล์สำหรับยื่นสรรพากรและไฟล์ Excel ประจำเดือน",
    ],
  },
  {
    title: "รายงานเจ้าของคลินิก และความปลอดภัยข้อมูล",
    summary: "รู้ยอดขาย กำไร และควบคุมสิทธิ์พนักงานได้จากทุกที่ผ่านคอม แท็บเล็ต หรือมือถือ",
    icon: BarChart3,
    items: [
      "รายงานผู้บริหารครบ 16 หมวด ทั้งยอดขายรายวัน กำไรขั้นต้น ยาและบริการขายดี และเปรียบเทียบยอดขายทุกสาขา",
      "สรุปค่ามือสัตวแพทย์ ค่าคอมมิชชันช่างอาบน้ำ-ตัดขน และสรุปลิ้นชักปิดกะแยกตามวิธีชำระเงินอัตโนมัติ",
      "แยกสิทธิ์การใช้งานตามตำแหน่งงาน ซ่อนต้นทุนและกำไรจากหน้าเคาน์เตอร์ พร้อมล็อกเลขเอกสารไม่ชนกันและเก็บประวัติการแก้ไขทุกครั้ง",
      "เปิดใช้งานผ่านเว็บได้ทุกเครื่อง ไม่ต้องลงโปรแกรม ไม่ต้องซื้อเซิร์ฟเวอร์ และดูยอดได้แม้ไม่อยู่ที่คลินิก",
    ],
  },
];

const COMPARISON_ROWS = [
  {
    topic: "ใช้งานผ่านคอม แท็บเล็ต และมือถือ ไม่ต้องลงโปรแกรม",
    zervy: "รองรับทุกเครื่อง + บันทึกร่างอัตโนมัติกันข้อมูลหลุด",
    legacy: "โปรแกรมติดตั้งรุ่นเก่าใช้ได้เฉพาะคอม Windows ในร้าน",
    foreign: "รองรับทุกเครื่อง",
  },
  {
    topic: "ครบทุกแผนก + จอทีวีเรียกคิวเสียงไทย + แพ็กเกจเติมล่วงหน้า",
    zervy: "OPD/IPD, อาบน้ำ, ฝากเลี้ยง, POS, แพ็กเกจ, จอทีวีเรียกคิวในระบบเดียว",
    legacy: "มักแยกขายหลายโปรแกรม หรือขาดจอเรียกคิวและแพ็กเกจ",
    foreign: "เน้นเฉพาะงานรักษา ไม่เน้นขายปลีก-ส่งและบริการแบบไทย",
  },
  {
    topic: "ลูกค้าต่างชาติ & การแจ้งเตือนผ่าน LINE OA",
    zervy: "จองคิว 2 ภาษา (TH/EN) + สมุดวัคซีนดิจิทัลพร้อมลายเซ็น/สติ๊กเกอร์ + LINE แจ้งเตือนอัตโนมัติ",
    legacy: "ไม่มีจองคิวออนไลน์ หรือมีเฉพาะการส่ง SMS เสียค่าข้อความเพิ่ม",
    foreign: "เน้นภาษาอังกฤษและบริการส่งข้อความของต่างประเทศ",
  },
  {
    topic: "ผลแล็บและคลังยาควบคุม (ข.ย.)",
    zervy: "ค่าอ้างอิงแล็บแยกตามชนิดสัตว์ + กราฟแนวโน้ม + ตัดล็อตหมดอายุก่อน + ส่งออกรายงาน ข.ย. Excel",
    legacy: "บันทึกผลทั่วไป บางระบบขาดกราฟแนวโน้มหรือรายงานยาควบคุม",
    foreign: "เชื่อมต่อเครื่องแล็บต่างประเทศได้เด่น แต่ไม่ทำรายงาน ข.ย. ไทย",
  },
  {
    topic: "บัญชีและภาษีไทย (ใบกำกับ A4, ภ.พ.30, 50 ทวิ, ไฟล์ส่งสรรพากร)",
    zervy: "ครบ 100% ตามมาตรฐานสรรพากรไทย พร้อมส่งสำนักงานบัญชี",
    legacy: "มีแค่ใบเสร็จย่อ ต้องนำมาทำตาราง Excel เองสิ้นเดือน",
    foreign: "ไม่รองรับระบบภาษีของประเทศไทย",
  },
  {
    topic: "ค่าใช้จ่ายรายเดือนและความโปร่งใส",
    zervy: "เปิดเผยราคา เริ่มต้น 990 บาท/เดือน ไม่มีค่าเซิร์ฟเวอร์",
    legacy: "ค่าซื้อขาดสูง มีค่าดูแลรายปี หรือไม่เปิดเผยราคาหน้าเว็บ",
    foreign: "สูงมาก (เฉลี่ย 9,000 บาท/เดือนขึ้นไป)",
  },
];

const PLANS = [
  {
    id: "starter",
    name: "Starter",
    audience: "เหมาะสำหรับคลินิกเปิดใหม่ หรือคลินิกขนาดกะทัดรัด 1–2 หมอ (1 สาขา)",
    monthly: "990",
    yearly: "9,900",
    featured: false,
    extraNote: "จำกัด 1 สาขา สูงสุด 3 บัญชีพนักงาน",
    features: [
      "โหมดคลินิกกะทัดรัด เมนูโล่ง พนักงานหน้าเคาน์เตอร์เริ่มใช้ได้ไว",
      "เวชระเบียนห้องตรวจ วัคซีน ฉลากยา 5 ขนาด (A4 / 80×50 / 70×40 / 60×40 / 50×30 มม.)",
      "ใบยินยอมการรักษา/ผ่าตัดเซ็นบนจอแท็บเล็ต และบันทึกร่างอัตโนมัติ",
      "คลังยา ตัดสต็อกล็อตใกล้หมดอายุก่อน และนำเข้าข้อมูลเริ่มต้น CSV/XLSX",
      "ใบเสร็จ 80 มม. และรับชำระผ่านคิวอาร์โค้ด PromptPay / จ่ายผสมหลายช่องทาง",
      "ปฏิทินนัดหมาย + สมุดวัคซีนดิจิทัลพร้อมลายเซ็นหมอและรูปสติ๊กเกอร์",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    badge: "แพ็กเกจแนะนำ",
    audience: "เหมาะสำหรับคลินิกครบวงจร โซนลูกค้าต่างชาติ และคลินิกที่ปิดงบภาษีเอง",
    monthly: "1,990",
    yearly: "19,900",
    featured: true,
    extraNote: "คุ้มที่สุด: ครบทั้งหน้างาน AI, X-Ray, 2 ภาษา และภาษีไทย",
    features: [
      "ทุกฟังก์ชันในแพ็กเกจ Starter (ไม่จำกัดบัญชีพนักงาน + เก็บประวัติแก้ไข)",
      "AI ร่าง SOAP + แจ้งเตือนยาตีกัน/ข้อห้ามตามชนิดและสายพันธุ์สัตว์",
      "ตัวดูภาพ X-Ray / DICOM พร้อม Preset ปอด-กระดูก, ลูกศร/วงกลม และวัดหัวใจ VHS",
      "จองคิวออนไลน์ 2 ภาษา (TH/EN) + จอทีวีเรียกคิวเสียง TH+EN + หน้า PDPA ครบชุด",
      "ระบบ IPD, อาบน้ำ-ตัดขน, ฝากเลี้ยง, POS พักบิล และแพ็กเกจเติมล่วงหน้า",
      "บัญชีและภาษีครบ (ใบกำกับ A4, ภ.พ.30, 50 ทวิ, ไฟล์สรรพากร) + บัญชี ข.ย. 9/10/11/13",
      "เชื่อมต่อ LINE OA แจ้งเตือนนัดหมาย/วัคซีนอัตโนมัติ + รายงานผู้บริหาร 16 หมวด",
    ],
  },
  {
    id: "hospital",
    name: "Hospital / หลายสาขา",
    audience: "เหมาะสำหรับโรงพยาบาลสัตว์ หรือคลินิกที่มีมากกว่า 1 สาขา",
    monthly: "3,490",
    yearly: "34,900",
    featured: false,
    extraNote: "สาขาเพิ่มเติม 990 บาท/สาขา/เดือน",
    features: [
      "ทุกฟังก์ชันในแพ็กเกจ Pro",
      "บริหารหลายสาขาในหน้าจอเดียว พร้อมใบโอนสต็อกระหว่างสาขา",
      "รายงานเปรียบเทียบยอดขายและกำไรของทุกสาขาแบบเรียลไทม์",
      "ตั้งชื่อเว็บไซต์เข้าใช้งานเฉพาะของโรงพยาบาล",
      "ทีมงานดูแลใกล้ชิด (Priority Support) และช่วยย้ายข้อมูลเดิมให้พร้อมใช้งาน",
    ],
  },
];

export default function BrochurePage() {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#042130]">
      {/* Skip link for keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#042130] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:outline-2 focus:outline-offset-2 focus:outline-[#5EEAD4]"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>

      {/* Top Navigation Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-[#CBD5E1] bg-white">
        <div className="mx-auto flex min-h-[64px] max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#042130]/20 bg-[#042130]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/zervy-logo.jpg"
                alt="โลโก้ Zervy Vet"
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <p className="text-base font-bold leading-tight text-[#042130]">
                Zervy Vet
              </p>
              <p className="text-xs text-[#374151]">
                ระบบบริหารคลินิกและโรงพยาบาลสัตว์
              </p>
            </div>
          </div>

          <nav
            aria-label="เมนูลัดโบรชัวร์"
            className="hidden items-center gap-6 text-sm font-medium text-[#042130] md:flex"
          >
            <a
              href="#features"
              className="rounded px-1 py-1 hover:text-[#0F766E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
            >
              ฟังก์ชันทั้งหมด
            </a>
            <a
              href="#compare"
              className="rounded px-1 py-1 hover:text-[#0F766E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
            >
              เปรียบเทียบระบบ
            </a>
            <a
              href="#pricing"
              className="rounded px-1 py-1 hover:text-[#0F766E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
            >
              แพ็กเกจราคา
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#042130] bg-white px-3.5 text-xs font-semibold text-[#042130] transition-colors hover:bg-[#F5F5F7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] sm:text-sm"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>บันทึกเป็น PDF</span>
            </button>
            <a
              href="https://line.me/R/ti/p/@454mnupe"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#042130] sm:text-sm"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>แชท LINE สอบถาม</span>
            </a>
          </div>
        </div>
      </header>

      <main id="main-content">
        {/* Hero Section */}
        <section className="border-b border-[#CBD5E1] bg-[#042130] text-white">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="max-w-3xl">
              <div className="mb-5 hidden items-center gap-3 print:flex">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/zervy-logo.jpg"
                  alt="Zervy Vet"
                  className="h-10 w-10 rounded-lg object-cover"
                />
                <span className="text-lg font-bold text-white">
                  Zervy Vet — เอกสารแนะนำระบบบริหารคลินิกและโรงพยาบาลสัตว์
                </span>
              </div>

              <h1 className="text-2xl font-bold leading-snug tracking-tight text-white sm:text-4xl">
                ระบบบริหารคลินิกและโรงพยาบาลสัตว์
                <br />
                ครบทุกแผนก จบเรื่องบัญชีและภาษีไทยในที่เดียว
              </h1>

              <p className="mt-4 text-base leading-relaxed text-[#E2E8F0] sm:text-lg">
                รวมงานนัดหมาย จอทีวีเรียกคิวเสียงไทย ห้องตรวจสัตวแพทย์ สัตว์ป่วยใน อาบน้ำ-ตัดขน
                ฝากเลี้ยง ขายของหน้าร้าน แพ็กเกจเติมล่วงหน้า และออกใบกำกับภาษีไว้ในหน้าจอเดียว
                เปิดใช้งานได้ทันทีทั้งคอมพิวเตอร์ แท็บเล็ต และมือถือ โดยไม่ต้องลงโปรแกรมและไม่ต้องซื้อเซิร์ฟเวอร์
              </p>

              <div className="no-print mt-8 flex flex-wrap gap-3">
                <a
                  href="https://line.me/R/ti/p/@454mnupe"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5EEAD4]"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>นัดชมระบบฟรีผ่าน LINE</span>
                </a>
                <Link
                  href="/book"
                  className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-white/50 bg-transparent px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5EEAD4]"
                >
                  ดูตัวอย่างหน้าจองคิวออนไลน์ 2 ภาษา
                </Link>
              </div>
            </div>

            {/* Key Value Highlights (Plain Clinic Language) */}
            <div className="mt-10 grid gap-4 border-t border-white/20 pt-8 sm:grid-cols-3">
              <div>
                <p className="text-base font-bold text-[#5EEAD4]">
                  ครบทุกแผนก ไม่ต้องต่อหลายโปรแกรม
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#E2E8F0]">
                  ตั้งแต่ลูกค้านัดคิว ตรวจรักษา สั่งยา อาบน้ำ-ตัดขน คิดเงิน จนถึงสรุปยอดส่งสรรพากร
                </p>
              </div>
              <div>
                <p className="text-base font-bold text-[#5EEAD4]">
                  พร้อมรองรับลูกค้าต่างชาติทันที
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#E2E8F0]">
                  หน้าจองคิว 2 ภาษา ไทย-อังกฤษ แสดงคิวว่างจริง พร้อมสมุดวัคซีนดิจิทัลบนมือถือ
                </p>
              </div>
              <div>
                <p className="text-base font-bold text-[#5EEAD4]">
                  เจ้าของดูยอดได้จากทุกที่
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#E2E8F0]">
                  สรุปรายรับ กำไร คอมมิชชัน และสต็อกยาแยกสาขา แยกสิทธิ์พนักงานป้องกันข้อมูลรั่วไหล
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: All 6 Functional Modules */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="max-w-2xl">
            <h2
              id="features-heading"
              className="text-2xl font-bold text-[#042130] sm:text-3xl"
            >
              ครบทุกฟังก์ชันที่คลินิกสัตว์ต้องใช้จริงทุกวัน
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#374151]">
              ออกแบบขั้นตอนการทำงานให้ตรงกับหน้างานของสัตวแพทย์ พนักงานต้อนรับ ช่างอาบน้ำ
              และเจ้าของคลินิกโดยเฉพาะ
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {FEATURE_GROUPS.map((group) => {
              const Icon = group.icon;
              return (
                <article
                  key={group.title}
                  className="break-inside-avoid rounded-2xl border border-[#CBD5E1] bg-white p-6"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#042130] text-white">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-[#042130]">
                        {group.title}
                      </h3>
                      <p className="mt-1 text-sm text-[#374151]">
                        {group.summary}
                      </p>
                    </div>
                  </div>

                  <ul className="mt-5 space-y-2.5 border-t border-[#E2E8F0] pt-4 text-sm leading-relaxed text-[#042130]">
                    {group.items.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check
                          className="mt-1 h-4 w-4 shrink-0 text-[#0F766E]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>

        {/* Section 2: Comparison Table */}
        <section
          id="compare"
          aria-labelledby="compare-heading"
          className="border-y border-[#CBD5E1] bg-white py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2
                id="compare-heading"
                className="text-2xl font-bold text-[#042130] sm:text-3xl"
              >
                แตกต่างจากโปรแกรมคลินิกแบบเดิมและโปรแกรมต่างประเทศอย่างไร
              </h2>
              <p className="mt-2 text-base text-[#374151]">
                เปรียบเทียบให้เห็นชัดเจนก่อนตัดสินใจเปลี่ยนระบบ
              </p>
            </div>

            <div className="mt-8 overflow-x-auto rounded-xl border border-[#94A3B8]">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-[#042130] text-white">
                    <th scope="col" className="w-[28%] px-4 py-3.5 font-semibold">
                      หัวข้อเปรียบเทียบ
                    </th>
                    <th
                      scope="col"
                      className="w-[26%] bg-[#0F766E] px-4 py-3.5 font-semibold"
                    >
                      Zervy Vet
                    </th>
                    <th scope="col" className="w-[23%] px-4 py-3.5 font-semibold">
                      โปรแกรมคลินิกแบบเก่า
                    </th>
                    <th scope="col" className="w-[23%] px-4 py-3.5 font-semibold">
                      โปรแกรมจากต่างประเทศ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#CBD5E1]">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.topic} className="align-top">
                      <th
                        scope="row"
                        className="bg-[#F8FAFC] px-4 py-3.5 font-semibold text-[#042130]"
                      >
                        {row.topic}
                      </th>
                      <td className="bg-[#F0FDFA] px-4 py-3.5 font-semibold text-[#042130]">
                        {row.zervy}
                      </td>
                      <td className="bg-white px-4 py-3.5 text-[#374151]">
                        {row.legacy}
                      </td>
                      <td className="bg-white px-4 py-3.5 text-[#374151]">
                        {row.foreign}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Section 3: Pricing Packages */}
        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2
                id="pricing-heading"
                className="text-2xl font-bold text-[#042130] sm:text-3xl"
              >
                แพ็กเกจราคาที่ชัดเจน ไม่มีค่าใช้จ่ายแอบแฝง
              </h2>
              <p className="mt-2 text-base text-[#374151]">
                เลือกแพ็กเกจให้เหมาะกับขนาดคลินิกของคุณ พร้อมโปรแกรมคลินิกนำร่องทดลองใช้ฟรี 30 วัน (จำกัด 5 แห่งแรก)
              </p>
            </div>

            {/* Monthly / Yearly Toggle */}
            <div
              role="group"
              aria-label="เลือกรอบการชำระเงิน"
              className="no-print inline-flex rounded-xl border border-[#94A3B8] bg-white p-1"
            >
              <button
                type="button"
                aria-pressed={cycle === "monthly"}
                onClick={() => setCycle("monthly")}
                className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] ${
                  cycle === "monthly"
                    ? "bg-[#042130] text-white"
                    : "text-[#042130] hover:bg-[#F5F5F7]"
                }`}
              >
                รายเดือน
              </button>
              <button
                type="button"
                aria-pressed={cycle === "yearly"}
                onClick={() => setCycle("yearly")}
                className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] ${
                  cycle === "yearly"
                    ? "bg-[#042130] text-white"
                    : "text-[#042130] hover:bg-[#F5F5F7]"
                }`}
              >
                รายปี (แถมฟรี 2 เดือน)
              </button>
            </div>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            {PLANS.map((plan) => (
              <article
                key={plan.id}
                className={`break-inside-avoid flex flex-col justify-between rounded-2xl border bg-white p-6 ${
                  plan.featured
                    ? "border-2 border-[#0F766E]"
                    : "border-[#CBD5E1]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xl font-bold text-[#042130]">
                      {plan.name}
                    </h3>
                    {plan.badge && (
                      <span className="rounded-md bg-[#0F766E] px-2.5 py-1 text-xs font-semibold text-white">
                        {plan.badge}
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-sm leading-relaxed text-[#374151]">
                    {plan.audience}
                  </p>

                  <div className="mt-5 border-y border-[#E2E8F0] py-4">
                    <p className="text-3xl font-bold tabular-nums text-[#042130]">
                      {cycle === "monthly" ? plan.monthly : plan.yearly}{" "}
                      <span className="text-sm font-medium text-[#374151]">
                        บาท / {cycle === "monthly" ? "เดือน" : "ปี"}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-[#374151]">
                      {cycle === "monthly"
                        ? `หรือชำระรายปี ${plan.yearly} บาท/ปี (ประหยัด 2 เดือน)`
                        : "เฉลี่ยคุ้มค่ากว่าแบบรายเดือน และฟรีค่าติดตั้งเริ่มต้น"}
                    </p>
                    {plan.extraNote && (
                      <p className="mt-1 text-xs font-semibold text-[#0F766E]">
                        {plan.extraNote}
                      </p>
                    )}
                  </div>

                  <ul className="mt-5 space-y-2.5 text-sm leading-relaxed text-[#042130]">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className="mt-1 h-4 w-4 shrink-0 text-[#0F766E]"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="no-print mt-6 pt-4">
                  <a
                    href="https://line.me/R/ti/p/@454mnupe"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex min-h-[46px] w-full items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#042130] ${
                      plan.featured
                        ? "bg-[#0F766E] text-white hover:bg-[#115E59]"
                        : "border border-[#042130] bg-white text-[#042130] hover:bg-[#F5F5F7]"
                    }`}
                  >
                    สอบถามแพ็กเกจ {plan.name}
                  </a>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 text-sm leading-relaxed text-[#042130]">
              <p className="font-bold">ค่าติดตั้ง & ย้ายข้อมูลเดิม (Onboarding)</p>
              <p className="mt-1 text-[#374151]">
                ปกติ <strong>2,500–5,000 บาท (ครั้งเดียว)</strong> รวมตั้งค่าฐานข้อมูลแยกเฉพาะคลินิก
                ช่วยนำเข้าไฟล์ CSV/Excel เดิม และสอนทีมงานใช้งานออนไลน์จนคล่อง
              </p>
              <p className="mt-1.5 text-xs font-semibold text-[#0F766E]">
                ฟรีค่าติดตั้งสำหรับแพ็กเกจรายปี และคลินิกนำร่อง (Founding Clinic) 5 แห่งแรก
              </p>
            </div>

            <div className="rounded-xl border border-[#CBD5E1] bg-white p-5 text-sm leading-relaxed text-[#042130]">
              <p className="font-bold">บริการเสริมตามการใช้งานจริง (Add-on)</p>
              <p className="mt-1 text-[#374151]">
                เสียงเรียกคิวมาตรฐานใช้เสียง Neural ในเบราว์เซอร์ฟรีตลอดอายุแพ็กเกจ
                หากต้องการเสียงคลาวด์พิเศษ (ElevenLabs) หรือโควตา AI ร่าง SOAP สูงเป็นพิเศษ
                สามารถเปิดเสริมตามการใช้งานจริงได้
              </p>
            </div>
          </div>
        </section>

        {/* Section 4: Contact & Demo CTA */}
        <section
          aria-labelledby="contact-heading"
          className="border-t border-[#CBD5E1] bg-[#042130] text-white"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-xl">
                <h2
                  id="contact-heading"
                  className="text-2xl font-bold text-white"
                >
                  ต้องการนัดชมระบบจริง 10 นาที หรือสมัครคลินิกนำร่องฟรี 30 วัน
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#E2E8F0]">
                  ติดต่อทีมงาน Zervy เพื่อพูดคุยความต้องการของคลินิกคุณ
                  ไม่มีค่าใช้จ่ายในการปรึกษาและไม่มีข้อผูกมัด
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <a
                  href="https://line.me/R/ti/p/@454mnupe"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5EEAD4]"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>แชทผ่าน LINE</span>
                </a>
                <a
                  href="tel:0924096447"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-white/60 bg-transparent px-6 text-sm font-semibold tabular-nums text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5EEAD4]"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  <span>โทร 092-409-6447</span>
                </a>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-white/20 pt-5 text-xs text-[#E2E8F0]">
              <span>Zervy Vet · ระบบบริหารจัดการคลินิกและโรงพยาบาลสัตว์</span>
              <LegalLinks
                lang="th"
                linkClassName="text-[#E2E8F0] hover:text-[#5EEAD4]"
                separatorClassName="text-white/40"
              />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
