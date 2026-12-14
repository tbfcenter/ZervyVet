-- ============================================================================
-- ระบบบริหารจัดการคลินิกรักษาสัตว์ (Enterprise Veterinary Clinic System)
-- Supabase PostgreSQL Schema (Full 31 Tables + Storage Bucket)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 0.1 สาขาคลินิก (branches)
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  phone text,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 0.2 ตั้งค่าคลินิก (clinic_settings)
create table if not exists public.clinic_settings (
  id uuid primary key default gen_random_uuid(),
  clinic_name text not null default 'VetClinic คลินิกรักษาสัตว์',
  tax_id text,
  promptpay_id text,
  bank_name text,
  bank_account_name text,
  bank_account_no text,
  phone text,
  address text,
  line_oa_id text,
  logo_url text,
  updated_at timestamptz not null default now()
);

-- 0.3 บุคลากรและสิทธิ์ผู้ใช้งาน (staff_profiles)
create table if not exists public.staff_profiles (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  full_name text not null,
  role text not null check (role in ('admin', 'vet', 'reception', 'groomer')),
  pin_code text not null default '1234',
  commission_percent numeric(5,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 1. เจ้าของสัตว์เลี้ยง (owners)
create table if not exists public.owners (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  member_code text unique not null,
  full_name text not null,
  phone text not null,
  line_id text,
  line_user_id text,
  address text,
  member_tier text not null default 'standard' check (member_tier in ('standard', 'silver', 'vip')),
  discount_percent numeric(5,2) not null default 0,
  deposit_balance numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. สัตว์เลี้ยง (pets)
create table if not exists public.pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.owners(id) on delete cascade,
  hn_code text unique not null,
  name text not null,
  species text not null default 'dog' check (species in ('dog', 'cat', 'exotic', 'other')),
  breed text,
  gender text check (gender in ('male', 'female', 'unknown')),
  is_neutered boolean not null default false,
  dob date,
  weight_kg numeric(6,2),
  allergies text,
  photo_url text,
  status text not null default 'active' check (status in ('active', 'deceased')),
  deceased_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. สินค้า ยา และบริการ (products)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  sku text unique not null,
  barcode text,
  name text not null,
  category text not null check (category in ('medicine', 'vaccine', 'supply', 'service', 'food', 'grooming', 'boarding')),
  base_unit text not null default 'ชิ้น',
  pack_unit text,
  conversion_rate numeric(10,2) not null default 1,
  cost_price numeric(12,2) not null default 0,
  sell_price numeric(12,2) not null default 0,
  stock_qty numeric(12,2) not null default 0,
  reorder_point numeric(12,2) not null default 10,
  is_track_stock boolean not null default true,
  default_usage_instruction text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. ล็อตสินค้าและวันหมดอายุ (product_batches)
create table if not exists public.product_batches (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  lot_no text not null,
  expiry_date date not null,
  qty_remaining numeric(12,2) not null default 0,
  cost_price numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

-- 5. ความเคลื่อนไหวสต็อก (stock_movements)
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  batch_id uuid references public.product_batches(id) on delete set null,
  movement_type text not null check (movement_type in ('in', 'out_visit', 'adjust', 'return', 'expired')),
  qty_change numeric(12,2) not null,
  ref_type text,
  ref_id uuid,
  note text,
  created_at timestamptz not null default now()
);

-- 6. เคสตรวจรักษา (visits)
create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  visit_no text unique not null,
  pet_id uuid not null references public.pets(id) on delete cascade,
  owner_id uuid not null references public.owners(id) on delete cascade,
  vet_staff_id uuid references public.staff_profiles(id) on delete set null,
  vet_name text,
  visit_type text not null default 'opd' check (visit_type in ('opd', 'ipd', 'vaccination', 'grooming', 'boarding')),
  status text not null default 'waiting' check (status in ('waiting', 'in_progress', 'ready_for_payment', 'billed', 'cancelled')),
  chief_complaint text,
  weight_kg numeric(6,2),
  temp_c numeric(4,1),
  heart_rate integer,
  resp_rate integer,
  subjective text,
  objective text,
  assessment text,
  plan text,
  diagnosis text,
  next_visit_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. ไฟล์แนบเคสตรวจ (visit_attachments)
create table if not exists public.visit_attachments (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete cascade,
  file_url text not null,
  file_type text not null default 'photo' check (file_type in ('photo', 'xray', 'lab_pdf', 'other')),
  caption text,
  created_at timestamptz not null default now()
);

-- 8. รายการยาและบริการในเคส (visit_items)
create table if not exists public.visit_items (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  item_name text not null,
  category text not null,
  quantity numeric(10,2) not null default 1,
  unit text not null default 'ชิ้น',
  unit_price numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null default 0,
  total_price numeric(12,2) not null default 0,
  usage_instruction text,
  dosage_note text,
  created_at timestamptz not null default now()
);

-- 9. ใบเสร็จรับเงิน / การเงิน (invoices)
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  invoice_no text unique not null,
  visit_id uuid references public.visits(id) on delete set null,
  owner_id uuid not null references public.owners(id) on delete cascade,
  subtotal numeric(12,2) not null default 0,
  member_discount numeric(12,2) not null default 0,
  extra_discount numeric(12,2) not null default 0,
  vat_amount numeric(12,2) not null default 0,
  grand_total numeric(12,2) not null default 0,
  deposit_used numeric(12,2) not null default 0,
  paid_amount numeric(12,2) not null default 0,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'transfer', 'credit_card', 'mixed')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid', 'refunded', 'void')),
  receipt_type text not null default 'receipt',
  void_reason text,
  issued_by text,
  issued_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 10. เงินมัดจำลูกค้า (owner_deposits)
create table if not exists public.owner_deposits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.owners(id) on delete cascade,
  amount numeric(12,2) not null,
  transaction_type text not null check (transaction_type in ('deposit_in', 'deposit_use', 'refund')),
  ref_invoice_id uuid references public.invoices(id) on delete set null,
  payment_method text not null default 'cash',
  note text,
  created_at timestamptz not null default now()
);

-- 11. รายจ่ายประจำวัน (daily_expenses)
create table if not exists public.daily_expenses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  expense_date date not null default current_date,
  category text not null,
  description text not null,
  amount numeric(12,2) not null,
  payment_method text not null default 'cash',
  created_at timestamptz not null default now()
);

-- 12. นัดหมาย (appointments)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  pet_id uuid not null references public.pets(id) on delete cascade,
  owner_id uuid not null references public.owners(id) on delete cascade,
  appointment_date date not null,
  appointment_time time,
  queue_type text not null default 'medical' check (queue_type in ('medical', 'vaccine', 'grooming', 'boarding')),
  reason text,
  status text not null default 'scheduled' check (status in ('scheduled', 'confirmed', 'arrived', 'completed', 'no_show', 'cancelled')),
  reminder_sent boolean not null default false,
  created_at timestamptz not null default now()
);

-- 13. กรงฝากเลี้ยง / IPD (cages)
create table if not exists public.cages (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  cage_code text unique not null,
  zone text not null check (zone in ('dog_s', 'dog_l', 'cat', 'isolation', 'ipd')),
  daily_rate numeric(10,2) not null default 350,
  status text not null default 'available' check (status in ('available', 'occupied', 'cleaning')),
  notes text,
  created_at timestamptz not null default now()
);

-- 14. การฝากเลี้ยง (boarding_stays)
create table if not exists public.boarding_stays (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  pet_id uuid not null references public.pets(id) on delete cascade,
  owner_id uuid not null references public.owners(id) on delete cascade,
  cage_id uuid not null references public.cages(id) on delete restrict,
  visit_id uuid references public.visits(id) on delete set null,
  check_in_at timestamptz not null default now(),
  expected_check_out_at timestamptz not null,
  actual_check_out_at timestamptz,
  daily_rate numeric(10,2) not null,
  feeding_note text,
  status text not null default 'active' check (status in ('active', 'checked_out', 'cancelled')),
  created_at timestamptz not null default now()
);

-- 15. คิวอาบน้ำ-ตัดขน (grooming_orders)
create table if not exists public.grooming_orders (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  queue_no text not null,
  pet_id uuid not null references public.pets(id) on delete cascade,
  owner_id uuid not null references public.owners(id) on delete cascade,
  visit_id uuid references public.visits(id) on delete set null,
  groomer_staff_id uuid references public.staff_profiles(id) on delete set null,
  groomer_name text,
  service_details text not null,
  special_note text,
  estimated_price numeric(10,2) not null default 0,
  notified_ready boolean not null default false,
  status text not null default 'waiting' check (status in ('waiting', 'bathing', 'drying', 'ready', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);

-- 16. สัตว์ป่วยใน (ipd_admissions)
create table if not exists public.ipd_admissions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  visit_id uuid not null references public.visits(id) on delete cascade,
  pet_id uuid not null references public.pets(id) on delete cascade,
  cage_id uuid references public.cages(id) on delete set null,
  primary_vet_name text,
  admitted_at timestamptz not null default now(),
  discharged_at timestamptz,
  status text not null default 'admitted' check (status in ('admitted', 'discharged', 'deceased')),
  treatment_plan text,
  created_at timestamptz not null default now()
);

-- 17. บันทึกอาการและส่งเวร IPD (ipd_care_logs)
create table if not exists public.ipd_care_logs (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid not null references public.ipd_admissions(id) on delete cascade,
  log_time timestamptz not null default now(),
  shift text not null check (shift in ('morning', 'afternoon', 'night')),
  temp_c numeric(4,1),
  heart_rate integer,
  resp_rate integer,
  appetite text,
  urination text,
  defecation text,
  treatment_given text,
  handover_note text,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

-- 18. ผลตรวจ Lab & X-Ray (lab_results)
create table if not exists public.lab_results (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete cascade,
  pet_id uuid not null references public.pets(id) on delete cascade,
  lab_type text not null check (lab_type in ('cbc', 'chemistry', 'urinalysis', 'blood_parasite', 'xray', 'ultrasound', 'other')),
  results_json jsonb default '{}'::jsonb,
  summary text,
  attachment_url text,
  performed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 19. ชุดรักษาและเทมเพลตโรค (treatment_bundles)
create table if not exists public.treatment_bundles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'general',
  diagnosis_template text,
  soap_subjective text,
  soap_objective text,
  soap_assessment text,
  soap_plan text,
  items_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 20. ใบยินยอมผ่าตัด/ดมยาสลบ/Admit (consent_forms)
create table if not exists public.consent_forms (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid references public.visits(id) on delete set null,
  pet_id uuid not null references public.pets(id) on delete cascade,
  owner_id uuid not null references public.owners(id) on delete cascade,
  form_type text not null check (form_type in ('surgery', 'anesthesia', 'ipd_admit', 'euthanasia', 'general')),
  title text not null,
  terms_text text not null,
  signer_name text not null,
  signature_data_url text not null,
  signed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 21. ประวัติวัคซีนและโปรแกรมป้องกัน (vaccine_records)
create table if not exists public.vaccine_records (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  visit_id uuid references public.visits(id) on delete set null,
  vaccine_name text not null,
  protocol_type text not null default 'vaccine' check (protocol_type in ('vaccine', 'deworming', 'tick_flea', 'heartworm')),
  dose_number text,
  administered_date date not null default current_date,
  next_due_date date,
  lot_no text,
  vet_name text,
  created_at timestamptz not null default now()
);

-- 22. การจองคิวออนไลน์ / Digital Intake (online_bookings)
create table if not exists public.online_bookings (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  owner_name text not null,
  phone text not null,
  line_id text,
  pet_name text not null,
  species text not null default 'dog',
  preferred_date date not null,
  preferred_time text,
  service_type text not null default 'medical' check (service_type in ('medical', 'vaccine', 'grooming', 'boarding')),
  symptoms text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- 23. ประวัติการแจ้งเตือน LINE / SMS (notification_logs)
create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'line' check (channel in ('line', 'sms')),
  recipient text not null,
  message text not null,
  ref_type text,
  ref_id uuid,
  status text not null default 'sent' check (status in ('sent', 'simulated', 'failed')),
  error_message text,
  created_at timestamptz not null default now()
);

-- 24. ใบประเมินค่ารักษา (treatment_estimates)
create table if not exists public.treatment_estimates (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  estimate_no text unique not null,
  visit_id uuid references public.visits(id) on delete set null,
  pet_id uuid not null references public.pets(id) on delete cascade,
  owner_id uuid not null references public.owners(id) on delete cascade,
  title text not null,
  items_json jsonb not null default '[]'::jsonb,
  total_amount numeric(12,2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'approved', 'converted', 'rejected')),
  approved_by_name text,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

-- 25. ปิดกะลิ้นชักเงินสด (shift_closings)
create table if not exists public.shift_closings (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  closing_date date not null default current_date,
  shift_name text not null default 'กะปกติ',
  closed_by text not null,
  system_cash numeric(12,2) not null default 0,
  actual_cash numeric(12,2) not null default 0,
  cash_variance numeric(12,2) not null default 0,
  system_transfer numeric(12,2) not null default 0,
  system_card numeric(12,2) not null default 0,
  total_expenses numeric(12,2) not null default 0,
  note text,
  created_at timestamptz not null default now()
);

-- 26. ใบสั่งซื้อสินค้า (purchase_orders)
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  po_no text unique not null,
  supplier_name text not null,
  status text not null default 'draft' check (status in ('draft', 'ordered', 'received', 'cancelled')),
  total_cost numeric(12,2) not null default 0,
  note text,
  created_by text,
  received_at timestamptz,
  created_at timestamptz not null default now()
);

-- 27. รายการในใบสั่งซื้อ (purchase_order_items)
create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  item_name text not null,
  qty_ordered numeric(12,2) not null default 1,
  unit text not null default 'ชิ้น',
  unit_cost numeric(12,2) not null default 0,
  total_cost numeric(12,2) not null default 0
);

-- 28. บันทึกตรวจสอบสิทธิ์และการแก้ไขบิล (audit_logs)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  performed_by text not null,
  role text,
  details text,
  created_at timestamptz not null default now()
);

-- 29. ใบลดหนี้ (tax_credit_notes)
create table if not exists public.tax_credit_notes (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  cn_no text unique not null,
  invoice_id uuid references public.invoices(id) on delete set null,
  ref_invoice_no text not null,
  customer_name text not null,
  customer_tax_id text,
  reason text not null,
  before_vat numeric(12,2) not null default 0,
  vat_amount numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,
  issued_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 30. รายงานภาษีซื้อ (purchase_tax_records)
create table if not exists public.purchase_tax_records (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  tax_date date not null default current_date,
  tax_invoice_no text not null,
  vendor_name text not null,
  vendor_tax_id text,
  description text,
  before_vat numeric(12,2) not null default 0,
  vat_amount numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

-- 31. หนังสือรับรองหักภาษี ณ ที่จ่าย 50 ทวิ (wht_certificates)
create table if not exists public.wht_certificates (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  cert_no text unique not null,
  payment_date date not null default current_date,
  form_type text not null default 'pnd3' check (form_type in ('pnd3', 'pnd53')),
  payee_name text not null,
  payee_tax_id text not null,
  payee_address text,
  income_type text not null,
  gross_amount numeric(12,2) not null default 0,
  wht_rate numeric(5,2) not null default 3,
  wht_amount numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

-- 32. รายการค่ามือ / คอมมิชชันรายบุคลากร (staff_commission_rules)
create table if not exists public.staff_commission_rules (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff_profiles(id) on delete cascade,
  item_label text not null,
  category text not null default 'all' check (category in ('all', 'medicine', 'vaccine', 'supply', 'service', 'food', 'grooming', 'boarding')),
  keyword text,
  calc_type text not null default 'percent' check (calc_type in ('percent', 'fixed_per_unit', 'fixed_per_case')),
  rate_value numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);

-- Storage Bucket สำหรับรูปสัตว์เลี้ยง, รูป OPD, ภาพ X-Ray และลายเซ็นยินยอม
insert into storage.buckets (id, name, public)
values ('clinic-media', 'clinic-media', true)
on conflict (id) do nothing;
