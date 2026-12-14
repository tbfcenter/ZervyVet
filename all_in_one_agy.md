# Master Blueprint & AGY Playbook: ระบบบริหารจัดการคลินิกรักษาสัตว์

> **อ้างอิงต้นแบบ:** DRX Veterinary System (`drxsystem.com`)  
> **เป้าหมาย:** ไฟล์เดียวจบ (All-in-One) สำหรับนำไปวางใน Workspace บน **AGY (Antigravity)** เพื่อสั่งพัฒนาทีละ Step อย่างแม่นยำและประหยัด Token ที่สุด

---

## 1. กฎเหล็กและ Tech Stack (AGY Rules)

* **Tech Stack:** Next.js (App Router) + TypeScript + Tailwind CSS + `shadcn/ui` + `lucide-react` + `sonner`
* **Database & Storage:** Supabase (PostgreSQL + Storage Bucket ชื่อ `clinic-media`)
* **UI & ภาษา:** ใช้ **ภาษาไทย** ทั้งหมดในหน้าจอ เมนู ปุ่ม และแจ้งเตือน (ใช้ฟอนต์ที่รองรับภาษาไทยชัดเจน)
* **ระบบพิมพ์ (ฉลากยา / ใบเสร็จ / ใบนัด):** ใช้ React Component + CSS `@media print` (ขนาด Thermal `80mm`, สติกเกอร์ยา `80mm x 50mm`, หรือ `A5`) **ห้ามลง Library สร้าง PDF ฝั่ง Server**
* **กฎประหยัด Token:**
  1. **1 Step = 1 Chat Session** (ทำเสร็จ -> ทดสอบ -> Commit Git -> เปิดแชทใหม่ทันที)
  2. ให้เสนอ **Implementation Plan** สั้นๆ ก่อนเขียนโค้ดทุกครั้ง
  3. ห้ามแก้ไขไฟล์นอก Scope ที่สั่ง (เช่น ห้ามแก้ Sidebar หรือ Global Layout ถ้าไม่ได้สั่ง)

---

## 2. ขอบเขตการพัฒนา 3 เฟส (Scope & Phasing)

### Phase 1: Core Clinic MVP (เปิดคลินิกใช้งานจริงได้ทันที)
* **Step 1.1 Foundation:** ขึ้นโครง Next.js + Supabase + Layout Sidebar ภาษาไทย + Dashboard สรุปยอดวันนี้
* **Step 1.2 เวชระเบียน (Records):** ค้นหาด่วน (ชื่อ/เบอร์/HN/รหัสสมาชิก), CRUD เจ้าของ+ระดับสมาชิก/ส่วนลด, CRUD สัตว์เลี้ยง+อัปโหลดรูป+Badge แพ้ยา, ปุ่มส่งเข้าคิว OPD
* **Step 1.3 ห้องตรวจ OPD:** คิวตรวจวันนี้, Timeline ประวัติย้อนหลัง, ฟอร์มตรวจ Vitals + SOAP + Diagnosis + นัดครั้งถัดไป + แนบรูปแผล
* **Step 1.4 สั่งจ่ายยา & ฉลากยา:** เลือกยา/บริการลงบิล (รองรับทศนิยม เช่น `0.5 cc`), พิมพ์ฉลากยา (`80mm x 50mm`), ปุ่มส่งหน้าการเงิน
* **Step 1.5 การเงิน & ใบเสร็จ:** รวมยอด+ส่วนลดสมาชิก+หักมัดจำ, เลือกวิธีชำระ, พิมพ์ใบเสร็จ/ใบกำกับภาษี (`80mm` / `A5`), แท็บรายรับ-รายจ่ายประจำวัน

### Phase 2: Clinic Operations (คลังยาและบริการเสริม)
* **Step 2.1 คลังยาแบ่งหน่วย (Inventory):** รองรับหน่วยใหญ่->หน่วยย่อย (`pack_unit` -> `base_unit`), รับเข้าคลังพร้อม Lot/วันหมดอายุ, ตัดสต็อกแบบ FEFO ตอนจ่ายเงิน, แจ้งเตือน Low Stock & ใกล้หมดอายุ 60 วัน
* **Step 2.2 คิวและนัดหมาย (Appointments):** มุมมองรายวัน/ปฏิทินรายเดือน, ปุ่ม "มาถึงแล้ว" ส่งเข้าคิว OPD/Grooming อัตโนมัติ, พิมพ์ใบนัด `80mm`
* **Step 2.3 อาบน้ำ-ตัดขน (Grooming):** บอร์ดแยกคิว (`รอคิว -> อาบน้ำ -> เป่าขน -> พร้อมรับ -> เสร็จสิ้น`) เลขคิว `G-xxx`, ปุ่มส่งคิดเงินไปหน้า `/billing`
* **Step 2.4 ฝากเลี้ยง (Boarding):** แผนผังกรง (`ว่าง/ไม่ว่าง/รอทำความสะอาด`), Check-in/Check-out คำนวณค่าฝากตามจำนวนคืนอัตโนมัติแล้วส่งคิดเงิน

### Phase 3: Hospital-Grade & Reports (สัตว์ป่วยในและรายงาน)
* **Step 3.1 สัตว์ป่วยใน (IPD Admit Plan):** ปุ่ม Admit จาก OPD, ตารางบันทึกอาการ & ส่งเวรแยกกะ (เช้า/บ่าย/ดึก), เพิ่มยาเข้าบิลระหว่าง Admit, ปุ่ม Discharge ส่งคิดเงิน
* **Step 3.2 ผล Lab & X-Ray:** ฟอร์มกรอก CBC/Blood Chem พร้อมไฮไลต์สีแดงเมื่อค่านอกเกณฑ์ปกติ + อัปโหลดภาพ X-Ray/PDF พร้อม Lightbox ขยายดู
* **Step 3.3 รายงานผู้บริหาร (Reports):** ตัวกรองช่วงวันที่, 3 แท็บ (การเงิน+กราฟ, คลังสินค้า, สถิติการรักษา Top 10) + ปุ่ม **Export CSV (UTF-8 BOM)**

### Out of Scope (ตัดออกเพื่อประหยัด Token)
* ❌ เชื่อมต่อ API ตรงกับเครื่องตรวจเลือด (IDEXX) — *ใช้กรอกค่า/แนบไฟล์แทน*
* ❌ ระบบสั่งซื้อสินค้า B2B Marketplace และระบบบัญชีแยกประเภท (ERP) เต็มรูปแบบ

---

## 3. โครงสร้างฐานข้อมูลย่อ (Database Schema Reference)

> **Storage Bucket:** `clinic-media` (public) สำหรับเก็บรูปสัตว์เลี้ยง, รูป OPD, ภาพ X-Ray และไฟล์ Lab  
> **รูปแบบรหัสอัตโนมัติ:** สมาชิก `MEM-0001` | สัตว์เลี้ยง `HN-0001` | เคสตรวจ `VN-YYYYMMDD-001` | ใบเสร็จ `INV-YYYYMMDD-001` | คิวอาบน้ำ `G-001`

| ตาราง (Table) | คอลัมน์สำคัญ (Key Columns) | สถานะ / หมายเหตุ |
| :--- | :--- | :--- |
| **`owners`** | `id`, `member_code`, `full_name`, `phone`, `line_id`, `address`, `member_tier`, `discount_percent`, `deposit_balance` | `member_tier`: `standard`, `silver`, `vip` |
| **`pets`** | `id`, `owner_id`, `hn_code`, `name`, `species`, `breed`, `gender`, `is_neutered`, `dob`, `weight_kg`, `allergies`, `photo_url`, `status` | `species`: `dog`, `cat`, `exotic`, `other`<br>`status`: `active`, `deceased` |
| **`products`** | `id`, `sku`, `name`, `category`, `base_unit`, `pack_unit`, `conversion_rate`, `cost_price`, `sell_price`, `stock_qty`, `reorder_point`, `is_track_stock`, `default_usage_instruction` | `category`: `medicine`, `vaccine`, `supply`, `service`, `food`, `grooming`, `boarding`<br>`stock_qty` เก็บเป็นหน่วยย่อย (`base_unit`) |
| **`product_batches`** | `id`, `product_id`, `lot_no`, `expiry_date`, `qty_remaining`, `cost_price` | ใช้ตัดสต็อกแบบ FEFO และแจ้งเตือนหมดอายุ |
| **`stock_movements`** | `id`, `product_id`, `batch_id`, `movement_type`, `qty_change`, `ref_type`, `ref_id`, `note` | `type`: `in`, `out_visit`, `adjust`, `return`, `expired` |
| **`visits`** | `id`, `visit_no`, `pet_id`, `owner_id`, `vet_name`, `visit_type`, `status`, `chief_complaint`, `weight_kg`, `temp_c`, `heart_rate`, `resp_rate`, `subjective`, `objective`, `assessment`, `plan`, `diagnosis`, `next_visit_date` | `visit_type`: `opd`, `ipd`, `vaccination`, `grooming`, `boarding`<br>`status`: `waiting`, `in_progress`, `ready_for_payment`, `billed`, `cancelled` |
| **`visit_attachments`** | `id`, `visit_id`, `file_url`, `file_type`, `caption` | `file_type`: `photo`, `xray`, `lab_pdf`, `other` |
| **`visit_items`** | `id`, `visit_id`, `product_id`, `item_name`, `category`, `quantity`, `unit`, `unit_price`, `discount_amount`, `total_price`, `usage_instruction`, `dosage_note` | รายการยา/บริการในเคส ใช้คิดเงิน + พิมพ์ฉลากยา |
| **`invoices`** | `id`, `invoice_no`, `visit_id`, `owner_id`, `subtotal`, `member_discount`, `extra_discount`, `vat_amount`, `grand_total`, `deposit_used`, `paid_amount`, `payment_method`, `payment_status`, `receipt_type`, `issued_at` | `payment_method`: `cash`, `transfer`, `credit_card`, `mixed`<br>`payment_status`: `unpaid`, `partial`, `paid`, `refunded`, `void` |
| **`owner_deposits`** | `id`, `owner_id`, `amount`, `transaction_type`, `ref_invoice_id`, `payment_method`, `note` | `type`: `deposit_in`, `deposit_use`, `refund` |
| **`daily_expenses`** | `id`, `expense_date`, `category`, `description`, `amount`, `payment_method` | บันทึกรายจ่ายประจำวันของคลินิก |
| **`appointments`** | `id`, `pet_id`, `owner_id`, `appointment_date`, `appointment_time`, `queue_type`, `reason`, `status`, `reminder_sent` | `queue_type`: `medical`, `vaccine`, `grooming`, `boarding`<br>`status`: `scheduled`, `confirmed`, `arrived`, `completed`, `no_show`, `cancelled` |
| **`cages`** | `id`, `cage_code`, `zone`, `daily_rate`, `status`, `notes` | `zone`: `dog_s`, `dog_l`, `cat`, `isolation`, `ipd`<br>`status`: `available`, `occupied`, `cleaning` |
| **`boarding_stays`** | `id`, `pet_id`, `owner_id`, `cage_id`, `visit_id`, `check_in_at`, `expected_check_out_at`, `actual_check_out_at`, `daily_rate`, `feeding_note`, `status` | `status`: `active`, `checked_out`, `cancelled` |
| **`grooming_orders`** | `id`, `queue_no`, `pet_id`, `owner_id`, `visit_id`, `service_details`, `special_note`, `estimated_price`, `status` | `status`: `waiting`, `bathing`, `drying`, `ready`, `completed`, `cancelled` |
| **`ipd_admissions`** | `id`, `visit_id`, `pet_id`, `cage_id`, `primary_vet_name`, `admitted_at`, `discharged_at`, `status`, `treatment_plan` | `status`: `admitted`, `discharged`, `deceased` |
| **`ipd_care_logs`** | `id`, `admission_id`, `log_time`, `shift`, `temp_c`, `heart_rate`, `resp_rate`, `appetite`, `urination`, `defecation`, `treatment_given`, `handover_note`, `recorded_by_name` | `shift`: `morning`, `afternoon`, `night` |
| **`lab_results`** | `id`, `visit_id`, `pet_id`, `lab_type`, `results_json`, `summary`, `attachment_url`, `performed_at` | `lab_type`: `cbc`, `chemistry`, `urinalysis`, `blood_parasite`, `xray`, `ultrasound`, `other` |

---

## 4. ชุด Prompt สั่งงานบน AGY ทีละ Step (Copy ไปใช้ได้เลย)

> **วิธีใช้:** วางไฟล์นี้ไว้ที่ `docs/vet_clinic_system_plan.md` ในโปรเจกต์ แล้ว Copy คำสั่งทีละข้อไปรันในแชทใหม่ของ AGY

### Phase 1: Core Clinic MVP
* **Step 1.1 (Setup & Shell):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 1.1: สร้างโปรเจกต์ Next.js + Tailwind + shadcn/ui + Supabase Client + TypeScript types ตาม Schema, สร้าง Sidebar เมนูภาษาไทยครบทุกโมดูล (หน้าอื่นใส่ Placeholder ไว้ก่อน) และหน้า Dashboard (/) แสดงยอดสรุปวันนี้ เสนอ Plan สั้นๆ ก่อนเริ่ม`
* **Step 1.2 (เวชระเบียน):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 1.2: สร้างโมดูลเวชระเบียนใน src/app/(dashboard)/records/ ค้นหาด่วน, CRUD เจ้าของ (auto-gen MEM-xxxx) และสัตว์เลี้ยง (auto-gen HN-xxxx, อัปโหลดรูปลง clinic-media, Badge แพ้ยาสีแดง) + ปุ่มส่งเข้าคิว OPD ห้ามแก้ Sidebar`
* **Step 1.3 (ห้องตรวจ OPD):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 1.3: สร้างหน้าห้องตรวจ OPD ใน src/app/(dashboard)/opd/ แสดงคิววันนี้, ประวัติย้อนหลัง (Timeline), ฟอร์ม Vitals + SOAP + Diagnosis + นัดครั้งถัดไป + อัปโหลดรูปประกอบการรักษา (ยังไม่ทำส่วนสั่งจ่ายยา)`
* **Step 1.4 (สั่งจ่ายยา & ฉลากยา):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 1.4: เพิ่ม PrescriptionPanel ในหน้า OPD ให้เลือกยา/บริการจาก products ลง visit_items (รองรับทศนิยม), ปุ่มพิมพ์ฉลากยา @media print ขนาด 80mm x 50mm และปุ่มส่งหน้าการเงิน (status='ready_for_payment')`
* **Step 1.5 (การเงิน & ใบเสร็จ):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 1.5: สร้างโมดูลการเงินใน src/app/(dashboard)/billing/ ดึงเคสรอชำระเงิน, คิดส่วนลดสมาชิก+หักมัดจำ, บันทึก invoices, พิมพ์ใบเสร็จ/ใบกำกับภาษี (80mm/A5) ด้วย @media print และแท็บรายรับ-รายจ่ายประจำวัน (daily_expenses)`

### Phase 2: Clinic Operations
* **Step 2.1 (คลังยาแบ่งหน่วย):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 2.1: สร้างโมดูลคลังสินค้าใน src/app/(dashboard)/inventory/ CRUD สินค้า/ยาแบ่งหน่วยย่อย, รับสินค้าเข้าคลังพร้อม Lot/วันหมดอายุ, แจ้งเตือน Low Stock & ใกล้หมดอายุ 60 วัน และเพิ่มฟังก์ชันตัดสต็อก FEFO ตอนปิดบิลในหน้า billing`
* **Step 2.2 (คิวและนัดหมาย):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 2.2: สร้างโมดูลนัดหมายใน src/app/(dashboard)/appointments/ มุมมองรายวันและปฏิทินรายเดือน, ปุ่ม "มาถึงแล้ว" ส่งเข้าคิว OPD/Grooming อัตโนมัติ และพิมพ์ใบนัด 80mm`
* **Step 2.3 (อาบน้ำ-ตัดขน):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 2.3: สร้างบอร์ดคิวอาบน้ำ-ตัดขนใน src/app/(dashboard)/grooming/ แยกสถานะ waiting -> bathing -> drying -> ready -> completed ออกเลขคิว G-xxx และปุ่มส่งคิดเงินไปหน้า /billing`
* **Step 2.4 (ฝากเลี้ยง):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 2.4: สร้างโมดูลฝากเลี้ยงใน src/app/(dashboard)/boarding/ แสดงผังกรงตามโซน (cages), ฟอร์ม Check-in และ Check-out คำนวณค่าฝากตามจำนวนคืนอัตโนมัติส่งไปหน้า /billing`

### Phase 3: Hospital-Grade & Reports
* **Step 3.1 (สัตว์ป่วยใน IPD):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 3.1: สร้างโมดูล IPD ใน src/app/(dashboard)/ipd/ เพิ่มปุ่ม Admit จากหน้า OPD, ตารางบันทึกอาการและส่งเวรแยกกะ (เช้า/บ่าย/ดึก), เพิ่มยาเข้าบิลระหว่าง Admit และปุ่ม Discharge ส่งหน้า /billing`
* **Step 3.2 (ผล Lab & X-Ray):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 3.2: สร้างแท็บ Lab/X-Ray ในหน้า OPD และหน้าประวัติ /lab ฟอร์มกรอก CBC/Blood Chemistry ไฮไลต์สีแดงเมื่อค่านอกเกณฑ์ปกติ + อัปโหลดและดูภาพ X-Ray แบบ Lightbox`
* **Step 3.3 (รายงานสรุป & Export):**  
  `อ้างอิง @docs/vet_clinic_system_plan.md ทำเฉพาะ Step 3.3: สร้างหน้ารายงานใน src/app/(dashboard)/reports/ กรองช่วงวันที่ได้ 3 แท็บ (การเงิน+กราฟ, คลังสินค้า, สถิติการรักษา Top 10) พร้อมปุ่ม Export CSV (UTF-8 BOM)`

---

## 5. ขั้นตอนเริ่มต้นใน 3 นาที (Quick Start)

1. **Supabase:** สร้างโปรเจกต์ -> รันไฟล์ `supabase/schema.sql` และ `supabase/seed.sql` (จากไฟล์ ZIP ที่ดาวน์โหลดไปก่อนหน้า) ใน SQL Editor
2. **Environment:** สร้างไฟล์ `.env.local` ที่ Root โปรเจกต์แล้วใส่ `NEXT_PUBLIC_SUPABASE_URL` กับ `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. **AGY:** วางไฟล์นี้ไว้ใน `docs/vet_clinic_system_plan.md` แล้วเริ่ม Copy **Prompt Step 1.1** ไปรันได้เลย