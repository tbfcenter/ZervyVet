-- ============================================================================
-- FULL DEMO SEED: ข้อมูลจำลองครบทุกหมวดหมู่สำหรับทดสอบระบบ Zervy Vet
-- วิธีใช้: คัดลอกทั้งหมดไปวางใน Supabase SQL Editor แล้วกด Run
-- (ออกแบบให้รันซ้ำได้ปลอดภัย และไม่ทับชื่อคลินิก/โลโก้/เลขบัญชีที่ตั้งไว้แล้ว)
-- ============================================================================

do $$
declare
  v_br_hq uuid;
  v_br_2 uuid;
  v_st_admin uuid;
  v_st_vet1 uuid;
  v_st_vet2 uuid;
  v_st_rec uuid;
  v_st_groom uuid;

  v_own1 uuid;
  v_own2 uuid;
  v_own3 uuid;
  v_own4 uuid;

  v_pet1 uuid;
  v_pet2 uuid;
  v_pet3 uuid;
  v_pet4 uuid;
  v_pet5 uuid;

  v_prod_med1 uuid;
  v_prod_med2 uuid;
  v_prod_med3 uuid;
  v_prod_vac1 uuid;
  v_prod_vac2 uuid;
  v_prod_sup1 uuid;
  v_prod_srv1 uuid;
  v_prod_srv2 uuid;
  v_prod_food1 uuid;
  v_prod_gr1 uuid;

  v_bat1 uuid;
  v_bat2 uuid;
  v_bat3 uuid;

  v_cage_ds1 uuid;
  v_cage_dl1 uuid;
  v_cage_cat1 uuid;
  v_cage_ipd1 uuid;
  v_cage_ipd2 uuid;

  v_vis_wait uuid;
  v_vis_prog uuid;
  v_vis_ready uuid;
  v_vis_billed uuid;
  v_vis_ipd uuid;

  v_inv1 uuid;
  v_inv2 uuid;
  v_adm1 uuid;
  v_po1 uuid;
begin
  -- 1. สาขา (Branches)
  insert into public.branches (code, name, phone, address, is_active)
  values
    ('HQ', 'สาขาสำนักงานใหญ่ (สุขุมวิท)', '02-111-2233', '123 ถ.สุขุมวิท กรุงเทพฯ', true),
    ('BR2', 'สาขาลาดพร้าว', '02-444-5566', '456 ถ.ลาดพร้าว กรุงเทพฯ', true)
  on conflict (code) do nothing;

  select id into v_br_hq from public.branches where code = 'HQ' limit 1;
  select id into v_br_2 from public.branches where code = 'BR2' limit 1;

  -- 2. บุคลากร (Staff Profiles)
  if not exists (select 1 from public.staff_profiles where full_name = 'น.สพ.ธนกร (ผู้บริหาร)') then
    insert into public.staff_profiles (branch_id, full_name, role, pin_code, commission_percent)
    values (v_br_hq, 'น.สพ.ธนกร (ผู้บริหาร)', 'admin', '0000', 0);
  end if;
  if not exists (select 1 from public.staff_profiles where full_name = 'สพ.ญ.พิมพ์ชนก (สัตวแพทย์)') then
    insert into public.staff_profiles (branch_id, full_name, role, pin_code, commission_percent)
    values (v_br_hq, 'สพ.ญ.พิมพ์ชนก (สัตวแพทย์)', 'vet', '1111', 10);
  end if;
  if not exists (select 1 from public.staff_profiles where full_name = 'น.สพ.ณัฐวุฒิ (ศัลยแพทย์)') then
    insert into public.staff_profiles (branch_id, full_name, role, pin_code, commission_percent)
    values (v_br_hq, 'น.สพ.ณัฐวุฒิ (ศัลยแพทย์)', 'vet', '1122', 15);
  end if;
  if not exists (select 1 from public.staff_profiles where full_name = 'คุณพลอย (เคาน์เตอร์)') then
    insert into public.staff_profiles (branch_id, full_name, role, pin_code, commission_percent)
    values (v_br_hq, 'คุณพลอย (เคาน์เตอร์)', 'reception', '2222', 0);
  end if;
  if not exists (select 1 from public.staff_profiles where full_name = 'คุณต้น (ช่างอาบน้ำ)') then
    insert into public.staff_profiles (branch_id, full_name, role, pin_code, commission_percent)
    values (v_br_hq, 'คุณต้น (ช่างอาบน้ำ)', 'groomer', '3333', 25);
  end if;

  select id into v_st_admin from public.staff_profiles where role = 'admin' limit 1;
  select id into v_st_vet1 from public.staff_profiles where full_name = 'สพ.ญ.พิมพ์ชนก (สัตวแพทย์)' limit 1;
  select id into v_st_vet2 from public.staff_profiles where full_name = 'น.สพ.ณัฐวุฒิ (ศัลยแพทย์)' limit 1;
  select id into v_st_rec from public.staff_profiles where role = 'reception' limit 1;
  select id into v_st_groom from public.staff_profiles where role = 'groomer' limit 1;

  -- 2.1 รายการค่ามือ / คอมมิชชันหลายรายการ (Staff Commission Rules)
  if v_st_vet1 is not null and not exists (select 1 from public.staff_commission_rules where staff_id = v_st_vet1) then
    insert into public.staff_commission_rules (staff_id, item_label, category, keyword, calc_type, rate_value)
    values
      (v_st_vet1, 'ค่าตรวจรักษา OPD', 'service', 'ตรวจ', 'percent', 30),
      (v_st_vet1, 'ค่าผ่าตัด / ทำหมัน', 'service', 'ผ่าตัด', 'percent', 25),
      (v_st_vet1, 'ค่าฉีดวัคซีน', 'vaccine', null, 'fixed_per_unit', 50),
      (v_st_vet1, 'ค่ายาและเวชภัณฑ์', 'medicine', null, 'percent', 5);
  end if;

  if v_st_groom is not null and not exists (select 1 from public.staff_commission_rules where staff_id = v_st_groom) then
    insert into public.staff_commission_rules (staff_id, item_label, category, keyword, calc_type, rate_value)
    values
      (v_st_groom, 'อาบน้ำ-ตัดขนทั่วไป', 'grooming', null, 'percent', 25),
      (v_st_groom, 'แพ็กเกจสปาโอโซน', 'grooming', 'สปา', 'fixed_per_case', 120);
  end if;

  -- 3. เจ้าของสัตว์เลี้ยง (Owners)
  insert into public.owners (branch_id, member_code, full_name, phone, line_id, address, member_tier, discount_percent, deposit_balance)
  values
    (v_br_hq, 'MEM-0001', 'คุณสมชาย ใจดี', '081-234-5678', '@somchai', '12/4 ถ.สุขุมวิท กรุงเทพฯ', 'vip', 10, 1500),
    (v_br_hq, 'MEM-0002', 'คุณสุนิสา รักสัตว์', '089-876-5432', '@sunisa', '88/9 ถ.ลาดพร้าว กรุงเทพฯ', 'silver', 5, 500),
    (v_br_hq, 'MEM-0003', 'คุณกิตติพงศ์ วัฒนา', '086-555-9090', '@kittipong', '45/1 ซ.ทองหล่อ กรุงเทพฯ', 'standard', 0, 0),
    (v_br_2,  'MEM-0004', 'คุณนภาวรรณ ศรีสุข', '092-333-4455', '@napawan', '99 ถ.รัชดาภิเษก กรุงเทพฯ', 'vip', 10, 2000)
  on conflict (member_code) do nothing;

  select id into v_own1 from public.owners where member_code = 'MEM-0001';
  select id into v_own2 from public.owners where member_code = 'MEM-0002';
  select id into v_own3 from public.owners where member_code = 'MEM-0003';
  select id into v_own4 from public.owners where member_code = 'MEM-0004';

  -- ประวัติเงินมัดจำ (Owner Deposits)
  if not exists (select 1 from public.owner_deposits where owner_id = v_own1) then
    insert into public.owner_deposits (owner_id, amount, transaction_type, payment_method, note)
    values
      (v_own1, 1500, 'deposit_in', 'transfer', 'มัดจำล่วงหน้าสำหรับตรวจและฝากเลี้ยง'),
      (v_own2, 500, 'deposit_in', 'cash', 'มัดจำอาบน้ำ-ตัดขน'),
      (v_own4, 2000, 'deposit_in', 'transfer', 'มัดจำค่าผ่าตัดทำหมัน');
  end if;

  -- 4. สัตว์เลี้ยง (Pets: ครบทั้งสุนัข แมว สัตว์พิเศษ แพ้ยา และเสียชีวิต)
  insert into public.pets (owner_id, hn_code, name, species, breed, gender, is_neutered, dob, weight_kg, allergies, status, deceased_at)
  values
    (v_own1, 'HN-0001', 'มะลิ', 'dog', 'พุดเดิ้ล', 'female', true, '2022-05-10', 4.5, 'Amoxicillin', 'active', null),
    (v_own1, 'HN-0002', 'โกโก้', 'cat', 'สก็อตติชโฟลด์', 'male', true, '2023-02-14', 3.8, null, 'active', null),
    (v_own2, 'HN-0003', 'ถุงทอง', 'dog', 'คอร์กี้', 'male', false, '2024-01-20', 10.2, null, 'active', null),
    (v_own3, 'HN-0004', 'โมจิ', 'exotic', 'กระต่ายฮอลแลนด์ลอป', 'female', false, '2024-06-01', 1.6, null, 'active', null),
    (v_own4, 'HN-0005', 'ลัคกี้', 'dog', 'โกลเด้น รีทรีฟเวอร์', 'male', true, '2015-03-15', 28.0, null, 'deceased', current_date - 30)
  on conflict (hn_code) do nothing;

  select id into v_pet1 from public.pets where hn_code = 'HN-0001';
  select id into v_pet2 from public.pets where hn_code = 'HN-0002';
  select id into v_pet3 from public.pets where hn_code = 'HN-0003';
  select id into v_pet4 from public.pets where hn_code = 'HN-0004';
  select id into v_pet5 from public.pets where hn_code = 'HN-0005';

  -- 5. สินค้า ยา และบริการ ครบทั้ง 7 หมวด (รวมสต็อกใกล้หมดและสต็อกติดลบ -2)
  insert into public.products (branch_id, sku, barcode, name, category, base_unit, pack_unit, conversion_rate, cost_price, sell_price, stock_qty, reorder_point, is_track_stock, default_usage_instruction)
  values
    (v_br_hq, 'MED-001', '8850000001001', 'Amoxicillin 250mg', 'medicine', 'เม็ด', 'แผง', 10, 4, 15, 120, 30, true, 'ทานครั้งละ 1 เม็ด วันละ 2 ครั้ง หลังอาหาร'),
    (v_br_hq, 'MED-002', '8850000001002', 'Meloxicam Suspension 1.5mg/ml', 'medicine', 'cc', 'ขวด', 15, 12, 35, 8, 15, true, 'ป้อนครั้งละ 0.5 cc วันละ 1 ครั้ง หลังอาหาร'),
    (v_br_hq, 'MED-003', '8850000001003', 'Doxycycline 100mg', 'medicine', 'เม็ด', 'แผง', 10, 6, 20, -2, 20, true, 'ทานครั้งละ 1 เม็ด วันละ 1 ครั้ง หลังอาหาร'),
    (v_br_hq, 'VAC-001', '8850000002001', 'วัคซีนรวมสุนัข 5 โรค', 'vaccine', 'เข็ม', 'กล่อง', 10, 180, 450, 6, 10, true, 'ฉีดเข้าใต้ผิวหนังปีละ 1 ครั้ง'),
    (v_br_hq, 'VAC-002', '8850000002002', 'วัคซีนพิษสุนัขบ้า', 'vaccine', 'เข็ม', 'กล่อง', 10, 60, 180, 25, 10, true, 'ฉีดกระตุ้นปีละ 1 ครั้ง'),
    (v_br_hq, 'SUP-001', '8850000003001', 'ชุดทำแผลปลอดเชื้อ + คอลลาร์', 'supply', 'ชุด', 'กล่อง', 10, 45, 120, 18, 10, true, null),
    (v_br_hq, 'SRV-001', null, 'ค่าตรวจร่างกายทั่วไป (OPD)', 'service', 'ครั้ง', null, 1, 0, 200, 0, 0, false, null),
    (v_br_hq, 'SRV-002', null, 'ค่าผ่าตัดทำหมันแมวเพศเมีย', 'service', 'ครั้ง', null, 1, 0, 1500, 0, 0, false, null),
    (v_br_hq, 'FOD-001', '8850000004001', 'อาหารสูตรฟื้นฟูหลังผ่าตัด (กระป๋อง)', 'food', 'กระป๋อง', 'แพ็ก', 6, 85, 145, 24, 12, true, null),
    (v_br_hq, 'GRM-001', null, 'แพ็กเกจอาบน้ำ-ตัดขน + สปาโอโซน', 'grooming', 'ครั้ง', null, 1, 0, 550, 0, 0, false, null)
  on conflict (sku) do nothing;

  select id into v_prod_med1 from public.products where sku = 'MED-001';
  select id into v_prod_med2 from public.products where sku = 'MED-002';
  select id into v_prod_med3 from public.products where sku = 'MED-003';
  select id into v_prod_vac1 from public.products where sku = 'VAC-001';
  select id into v_prod_vac2 from public.products where sku = 'VAC-002';
  select id into v_prod_sup1 from public.products where sku = 'SUP-001';
  select id into v_prod_srv1 from public.products where sku = 'SRV-001';
  select id into v_prod_srv2 from public.products where sku = 'SRV-002';
  select id into v_prod_food1 from public.products where sku = 'FOD-001';
  select id into v_prod_gr1 from public.products where sku = 'GRM-001';

  -- 6. ล็อตสินค้าและวันหมดอายุ (รวมล็อตใกล้หมดอายุ 25-40 วัน)
  if not exists (select 1 from public.product_batches where lot_no = 'LOT-AMX-2601') then
    insert into public.product_batches (product_id, lot_no, expiry_date, qty_remaining, cost_price)
    values
      (v_prod_med1, 'LOT-AMX-2601', current_date + 180, 120, 4),
      (v_prod_med2, 'LOT-MLX-2602', current_date + 25, 8, 12),
      (v_prod_vac1, 'LOT-VAC-2603', current_date + 40, 6, 180),
      (v_prod_vac2, 'LOT-RAB-2604', current_date + 210, 25, 60);
  end if;

  select id into v_bat1 from public.product_batches where lot_no = 'LOT-AMX-2601' limit 1;
  select id into v_bat2 from public.product_batches where lot_no = 'LOT-MLX-2602' limit 1;
  select id into v_bat3 from public.product_batches where lot_no = 'LOT-VAC-2603' limit 1;

  -- 7. กรงฝากเลี้ยงและกรง IPD
  insert into public.cages (branch_id, cage_code, zone, daily_rate, status, notes)
  values
    (v_br_hq, 'D-S01', 'dog_s', 350, 'available', 'กรงสุนัขเล็ก'),
    (v_br_hq, 'D-L01', 'dog_l', 500, 'occupied', 'กรงสุนัขใหญ่'),
    (v_br_hq, 'C-01', 'cat', 350, 'available', 'คอนโดแมว'),
    (v_br_hq, 'C-02', 'cat', 350, 'cleaning', 'รอฆ่าเชื้อ'),
    (v_br_hq, 'IPD-01', 'ipd', 600, 'occupied', 'กรงสัตว์ป่วยในพร้อมเสาน้ำเกลือ'),
    (v_br_hq, 'IPD-02', 'ipd', 600, 'available', 'กรงสัตว์ป่วยในห้องออกซิเจน')
  on conflict (cage_code) do nothing;

  select id into v_cage_ds1 from public.cages where cage_code = 'D-S01';
  select id into v_cage_dl1 from public.cages where cage_code = 'D-L01';
  select id into v_cage_cat1 from public.cages where cage_code = 'C-01';
  select id into v_cage_ipd1 from public.cages where cage_code = 'IPD-01';
  select id into v_cage_ipd2 from public.cages where cage_code = 'IPD-02';

  -- 8. เคสตรวจรักษา (Visits ครบทุกสถานะ: waiting, in_progress, ready_for_payment, billed, ipd)
  insert into public.visits (branch_id, visit_no, pet_id, owner_id, vet_staff_id, vet_name, visit_type, status, chief_complaint, weight_kg, temp_c, heart_rate, resp_rate, subjective, objective, assessment, plan, diagnosis, next_visit_date)
  values
    (v_br_hq, 'VN-DEMO-001', v_pet1, v_own1, v_st_vet1, 'สพ.ญ.พิมพ์ชนก (สัตวแพทย์)', 'opd', 'in_progress', 'ซึม เบื่ออาหาร มีไข้ต่ำ 1 วัน', 4.5, 39.2, 112, 28, 'เจ้าของแจ้งว่าน้องไม่กินอาหารเช้า ซึมลง', 'T 39.2 C เยื่อเมือกสีชมพู คลำท้องไม่เจ็บ', 'สงสัยภาวะติดเชื้อทางเดินอาหารเบื้องต้น', 'ให้ยาลดไข้/ลดปวด และนัดดูอาการ 3 วัน', 'Mild Gastroenteritis', current_date + 3),
    (v_br_hq, 'VN-DEMO-002', v_pet3, v_own2, v_st_vet1, 'สพ.ญ.พิมพ์ชนก (สัตวแพทย์)', 'vaccination', 'ready_for_payment', 'ฉีดวัคซีนรวมประจำปี + พิษสุนัขบ้า', 10.2, 38.4, 96, 22, 'แข็งแรงดี กินอาหารปกติ', 'ตรวจร่างกายปกติพร้อมรับวัคซีน', 'Healthy for vaccination', 'ฉีดวัคซีนรวม 5 โรค + พิษสุนัขบ้า งดอาบน้ำ 7 วัน', 'Annual Vaccination', current_date + 365),
    (v_br_hq, 'VN-DEMO-003', v_pet4, v_own3, null, null, 'opd', 'waiting', 'ตรวจสุขภาพประจำปีและตัดเล็บกระต่าย', 1.6, 38.8, 180, 42, null, null, null, null, null, null),
    (v_br_hq, 'VN-DEMO-004', v_pet1, v_own1, v_st_vet1, 'สพ.ญ.พิมพ์ชนก (สัตวแพทย์)', 'opd', 'billed', 'ทำแผลและรับยาต่อเนื่อง', 4.5, 38.5, 104, 24, 'แผลแห้งดี ไม่มีหนอง', 'แผลบริเวณขาหน้าสะอาด', 'Healing wound', 'ล้างแผลและจ่ายอาหารฟื้นฟู', 'Wound Follow-up', null),
    (v_br_hq, 'VN-DEMO-005', v_pet2, v_own1, v_st_vet2, 'น.สพ.ณัฐวุฒิ (ศัลยแพทย์)', 'ipd', 'in_progress', 'อาเจียนหลายครั้ง ขาดน้ำปานกลาง', 3.8, 38.9, 145, 32, 'อาเจียน 4 ครั้งตั้งแต่เมื่อคืน', 'Dehydration 6% ให้น้ำเกลือเข้าเส้นเลือด', 'Acute Vomiting / Dehydration', 'รับไว้ดูแลใน IPD ให้น้ำเกลือ IV Fluid และยาลดอาเจียน', 'Acute Gastritis (IPD)', null)
  on conflict (visit_no) do nothing;

  select id into v_vis_prog from public.visits where visit_no = 'VN-DEMO-001';
  select id into v_vis_ready from public.visits where visit_no = 'VN-DEMO-002';
  select id into v_vis_wait from public.visits where visit_no = 'VN-DEMO-003';
  select id into v_vis_billed from public.visits where visit_no = 'VN-DEMO-004';
  select id into v_vis_ipd from public.visits where visit_no = 'VN-DEMO-005';

  -- รายการยาและบริการในเคส (Visit Items)
  if not exists (select 1 from public.visit_items where visit_id = v_vis_prog) then
    insert into public.visit_items (visit_id, product_id, item_name, category, quantity, unit, unit_price, discount_amount, total_price, usage_instruction, dosage_note)
    values
      (v_vis_prog, v_prod_srv1, 'ค่าตรวจร่างกายทั่วไป (OPD)', 'service', 1, 'ครั้ง', 200, 0, 200, null, null),
      (v_vis_prog, v_prod_med2, 'Meloxicam Suspension 1.5mg/ml', 'medicine', 1.5, 'cc', 35, 0, 52.5, 'ป้อนครั้งละ 0.5 cc วันละ 1 ครั้ง หลังอาหาร 3 วัน', 'คำนวณตามน้ำหนัก 4.5 กก.');
  end if;

  if not exists (select 1 from public.visit_items where visit_id = v_vis_ready) then
    insert into public.visit_items (visit_id, product_id, item_name, category, quantity, unit, unit_price, discount_amount, total_price, usage_instruction)
    values
      (v_vis_ready, v_prod_srv1, 'ค่าตรวจร่างกายทั่วไป (OPD)', 'service', 1, 'ครั้ง', 200, 0, 200, null),
      (v_vis_ready, v_prod_vac1, 'วัคซีนรวมสุนัข 5 โรค', 'vaccine', 1, 'เข็ม', 450, 0, 450, 'ฉีดเข้าใต้ผิวหนัง'),
      (v_vis_ready, v_prod_vac2, 'วัคซีนพิษสุนัขบ้า', 'vaccine', 1, 'เข็ม', 180, 0, 180, 'ฉีดเข้าใต้ผิวหนัง');
  end if;

  if not exists (select 1 from public.visit_items where visit_id = v_vis_billed) then
    insert into public.visit_items (visit_id, product_id, item_name, category, quantity, unit, unit_price, discount_amount, total_price)
    values
      (v_vis_billed, v_prod_srv1, 'ค่าตรวจร่างกายทั่วไป (OPD)', 'service', 1, 'ครั้ง', 200, 0, 200),
      (v_vis_billed, v_prod_sup1, 'ชุดทำแผลปลอดเชื้อ + คอลลาร์', 'supply', 1, 'ชุด', 120, 0, 120),
      (v_vis_billed, v_prod_food1, 'อาหารสูตรฟื้นฟูหลังผ่าตัด (กระป๋อง)', 'food', 2, 'กระป๋อง', 145, 0, 290);
  end if;

  -- 9. ความเคลื่อนไหวสต็อก (รวมเคสตัดสต็อกติดลบเพื่อตามรอยในรายงาน)
  if not exists (select 1 from public.stock_movements where note like '%LOT-AMX-2601%') then
    insert into public.stock_movements (product_id, batch_id, movement_type, qty_change, ref_type, ref_id, note)
    values
      (v_prod_med1, v_bat1, 'in', 120, 'receive', null, 'รับเข้า Lot LOT-AMX-2601 (12 แผง)'),
      (v_prod_med2, v_bat2, 'out_visit', -1.5, 'visit', v_vis_prog, 'ตัดสต็อกเคส VN-DEMO-001 (มะลิ)'),
      (v_prod_med3, null, 'out_visit', -5, 'visit', v_vis_billed, 'ตัดสต็อกเกินยอด Lot ทำให้คงเหลือติดลบ (-2 เม็ด)'),
      (v_prod_vac1, v_bat3, 'adjust', -1, 'stock_count', null, 'ตรวจนับสต็อกจริง พบขวดแตก 1 เข็ม');
  end if;

  -- 10. ใบเสร็จรับเงิน / ใบกำกับภาษี (Invoices: จ่ายแล้ว + ยกเลิก 1 ใบ)
  insert into public.invoices (branch_id, invoice_no, visit_id, owner_id, subtotal, member_discount, extra_discount, vat_amount, grand_total, deposit_used, paid_amount, payment_method, payment_status, receipt_type, void_reason, issued_by, issued_at)
  values
    (v_br_hq, 'INV-DEMO-001', v_vis_billed, v_own1, 610, 61, 0, 35.92, 549, 0, 549, 'transfer', 'paid', 'tax_invoice', null, 'คุณพลอย (เคาน์เตอร์)', now()),
    (v_br_hq, 'INV-DEMO-002', null, v_own2, 1500, 75, 0, 93.22, 1425, 0, 1425, 'cash', 'paid', 'tax_invoice', null, 'คุณพลอย (เคาน์เตอร์)', now() - interval '1 day'),
    (v_br_hq, 'INV-DEMO-003', null, v_own3, 450, 0, 0, 29.44, 450, 0, 450, 'credit_card', 'void', 'tax_invoice', 'ออกรายการซ้ำ ยกเลิกเพื่อออกบิลใหม่', 'น.สพ.ธนกร (ผู้บริหาร)', now() - interval '1 day')
  on conflict (invoice_no) do nothing;

  select id into v_inv1 from public.invoices where invoice_no = 'INV-DEMO-001';
  select id into v_inv2 from public.invoices where invoice_no = 'INV-DEMO-002';

  -- 11. รายจ่ายประจำวัน (Daily Expenses)
  if not exists (select 1 from public.daily_expenses where description = 'ซื้อสำลี แอลกอฮอล์ และผ้าก๊อซเพิ่ม') then
    insert into public.daily_expenses (branch_id, expense_date, category, description, amount, payment_method)
    values
      (v_br_hq, current_date, 'ค่าเวชภัณฑ์', 'ซื้อสำลี แอลกอฮอล์ และผ้าก๊อซเพิ่ม', 340, 'cash'),
      (v_br_hq, current_date, 'ค่าสาธารณูปโภค', 'ค่าน้ำดื่มและของใช้เคาน์เตอร์', 180, 'cash'),
      (v_br_hq, current_date - 1, 'ค่าซ่อมบำรุง', 'ค่าล้างเครื่องปรับอากาศห้องตรวจ', 1200, 'transfer');
  end if;

  -- 12. นัดหมายและจองคิวออนไลน์ (Appointments & Online Bookings)
  if not exists (select 1 from public.appointments where reason = 'ติดตามอาการไข้และตรวจร่างกายซ้ำ') then
    insert into public.appointments (branch_id, pet_id, owner_id, appointment_date, appointment_time, queue_type, reason, status, reminder_sent)
    values
      (v_br_hq, v_pet1, v_own1, current_date, '14:00', 'medical', 'ติดตามอาการไข้และตรวจร่างกายซ้ำ', 'confirmed', false),
      (v_br_hq, v_pet3, v_own2, current_date, '16:00', 'grooming', 'อาบน้ำ-ตัดขนแพ็กเกจสปา', 'scheduled', true),
      (v_br_hq, v_pet4, v_own3, current_date + 2, '10:30', 'vaccine', 'ตรวจสุขภาพกระต่าย', 'scheduled', false);
  end if;

  if not exists (select 1 from public.online_bookings where owner_name = 'คุณภัทราพร จันทร์เพ็ญ') then
    insert into public.online_bookings (branch_id, owner_name, phone, line_id, pet_name, species, preferred_date, preferred_time, service_type, symptoms, status)
    values
      (v_br_hq, 'คุณภัทราพร จันทร์เพ็ญ', '084-112-3344', '@pattraporn', 'ปุยฝ้าย', 'cat', current_date + 1, '10:00', 'vaccine', 'ฉีดวัคซีนรวมแมวเข็มแรก', 'pending'),
      (v_br_hq, 'คุณวรพล สุขสันต์', '087-998-7766', '@worapon', 'ชาไทย', 'dog', current_date + 1, '15:00', 'grooming', 'อาบน้ำ-ตัดทรงหมี น้องค่อนข้างกลัวไดร์เป่าขน', 'pending');
  end if;

  -- 13. ฝากเลี้ยง (Boarding Stays)
  if not exists (select 1 from public.boarding_stays where pet_id = v_pet3 and status = 'active') then
    insert into public.boarding_stays (branch_id, pet_id, owner_id, cage_id, check_in_at, expected_check_out_at, daily_rate, feeding_note, status)
    values (v_br_hq, v_pet3, v_own2, v_cage_dl1, now() - interval '1 day', now() + interval '2 days', 500, 'อาหารเม็ด Royal Canin 2 มื้อ เช้า-เย็น 80 กรัม', 'active');
  end if;

  -- 14. อาบน้ำ-ตัดขน (Grooming Orders - Kanban)
  if not exists (select 1 from public.grooming_orders where queue_no = 'G-DEMO-01') then
    insert into public.grooming_orders (branch_id, queue_no, pet_id, owner_id, groomer_staff_id, groomer_name, service_details, special_note, estimated_price, notified_ready, status)
    values
      (v_br_hq, 'G-DEMO-01', v_pet1, v_own1, v_st_groom, 'คุณต้น (ช่างอาบน้ำ)', 'อาบน้ำ-เป่าขน + ตัดแต่งหน้ากลม', 'ระวังบริเวณใบหู', 450, false, 'ready'),
      (v_br_hq, 'G-DEMO-02', v_pet3, v_own2, v_st_groom, 'คุณต้น (ช่างอาบน้ำ)', 'อาบน้ำสูตรลดขนร่วง + แพ็กเกจสปาโอโซน', null, 550, false, 'bathing'),
      (v_br_hq, 'G-DEMO-03', v_pet2, v_own1, v_st_groom, 'คุณต้น (ช่างอาบน้ำ)', 'อาบน้ำแมวขนยาว + ตัดเล็บ', 'ขี้ตกใจ ใช้ผ้าห่อเบาๆ', 400, false, 'waiting'),
      (v_br_hq, 'G-DEMO-04', v_pet4, v_own3, v_st_groom, 'คุณต้น (ช่างอาบน้ำ)', 'เป่าขนแห้ง + แปรงสังกะตัง + ตัดเล็บ', 'เปิดไดร์ลมเบา', 300, false, 'drying');
  end if;

  -- 15. สัตว์ป่วยใน IPD + บันทึกส่งเวร (IPD Admissions & Care Logs)
  if not exists (select 1 from public.ipd_admissions where visit_id = v_vis_ipd) then
    insert into public.ipd_admissions (branch_id, visit_id, pet_id, cage_id, primary_vet_name, admitted_at, status, treatment_plan)
    values (v_br_hq, v_vis_ipd, v_pet2, v_cage_ipd1, 'น.สพ.ณัฐวุฒิ (ศัลยแพทย์)', now() - interval '1 day', 'admitted', 'IV Fluid LRS 15 ml/hr + ยาลดอาเจียนทุก 12 ชม.');
  end if;

  select id into v_adm1 from public.ipd_admissions where visit_id = v_vis_ipd limit 1;

  if v_adm1 is not null and not exists (select 1 from public.ipd_care_logs where admission_id = v_adm1) then
    insert into public.ipd_care_logs (admission_id, shift, temp_c, heart_rate, resp_rate, appetite, urination, defecation, treatment_given, handover_note, recorded_by_name)
    values
      (v_adm1, 'morning', 38.6, 136, 28, 'เริ่มเลียอาหารเปียกได้เล็กน้อย', 'ปกติ', 'ยังไม่ถ่าย', 'ฉีด Cerenia 0.4 ml SC + เช็กสายน้ำเกลือ', 'ไม่อาเจียนแล้ว รอดูอาการกะบ่าย', 'สพ.ญ.พิมพ์ชนก'),
      (v_adm1, 'afternoon', 38.4, 128, 26, 'กินอาหารเปียกได้ครึ่งถ้วย', 'ปกติ', 'ถ่ายเป็นก้อนนิ่ม', 'ให้ IV Fluid ต่อเนื่อง', 'อาการดีขึ้นมาก พร้อมประเมินกลับบ้านพรุ่งนี้', 'น.สพ.ณัฐวุฒิ');
  end if;

  -- 16. ผลตรวจ Lab (CBC + เคมีเลือดหลายวันสำหรับกราฟแนวโน้มสุนัข/แมว + ภาพ X-Ray ตัวอย่าง)
  if not exists (select 1 from public.lab_results where visit_id = v_vis_prog and lab_type = 'cbc') then
    insert into public.lab_results (visit_id, pet_id, lab_type, results_json, summary, performed_at)
    values
      (v_vis_prog, v_pet1, 'cbc', '{"WBC": 19.4, "HCT": 41, "PLT": 260, "BUN": 18, "CREA": 1.1, "ALT": 48}'::jsonb, 'ค่าเม็ดเลือดขาว (WBC) สูงกว่าเกณฑ์ปกติ บ่งชี้ภาวะอักเสบ/ติดเชื้อ', now());
  end if;

  if not exists (select 1 from public.lab_results where pet_id = v_pet1 and lab_type = 'chemistry') then
    insert into public.lab_results (visit_id, pet_id, lab_type, results_json, summary, performed_at)
    values
      (v_vis_billed, v_pet1, 'chemistry', '{"WBC": 11.2, "HCT": 44, "PLT": 310, "BUN": 16, "CREA": 1.0, "ALT": 42, "ALP": 88, "GLU": 96}'::jsonb, 'ผลตรวจสุขภาพประจำปี ค่าตับ-ไตปกติทั้งหมด', now() - interval '30 days'),
      (v_vis_billed, v_pet1, 'chemistry', '{"WBC": 14.8, "HCT": 42, "PLT": 285, "BUN": 21, "CREA": 1.5, "ALT": 138, "ALP": 120, "GLU": 112}'::jsonb, 'ค่า ALT สูงขึ้นเล็กน้อย นัดติดตามผลซ้ำ', now() - interval '14 days');
  end if;

  if not exists (select 1 from public.lab_results where pet_id = v_pet1 and lab_type = 'xray') then
    insert into public.lab_results (visit_id, pet_id, lab_type, results_json, summary, attachment_url, performed_at)
    values (
      v_vis_prog,
      v_pet1,
      'xray',
      '{}'::jsonb,
      'ภาพรังสีช่องอก (Lateral Thorax) ตัวอย่างสำหรับทดลองปรับแสง/คอนทราสต์/กลับสี/ไม้บรรทัด',
      'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20800%20600%22%3E%3Cdefs%3E%3CradialGradient%20id%3D%22lung%22%20cx%3D%2250%25%22%20cy%3D%2248%25%22%20r%3D%2242%25%22%3E%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%23475569%22%2F%3E%3Cstop%20offset%3D%2255%25%22%20stop-color%3D%22%231e293b%22%2F%3E%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%23020617%22%2F%3E%3C%2FradialGradient%3E%3C%2Fdefs%3E%3Crect%20width%3D%22800%22%20height%3D%22600%22%20fill%3D%22%23020617%22%2F%3E%3Cellipse%20cx%3D%22400%22%20cy%3D%22300%22%20rx%3D%22270%22%20ry%3D%22170%22%20fill%3D%22url(%23lung)%22%2F%3E%3Cpath%20d%3D%22M170%20235%20Q400%20195%20630%20245%22%20fill%3D%22none%22%20stroke%3D%22%23e2e8f0%22%20stroke-width%3D%2216%22%20stroke-opacity%3D%220.65%22%2F%3E%3Cg%20stroke%3D%22%23cbd5e1%22%20stroke-width%3D%227%22%20stroke-opacity%3D%220.42%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M240%20225%20Q260%20340%20290%20410%22%2F%3E%3Cpath%20d%3D%22M290%20218%20Q312%20342%20342%20416%22%2F%3E%3Cpath%20d%3D%22M340%20214%20Q364%20340%20392%20420%22%2F%3E%3Cpath%20d%3D%22M390%20212%20Q412%20338%20438%20416%22%2F%3E%3Cpath%20d%3D%22M440%20214%20Q460%20334%20486%20408%22%2F%3E%3Cpath%20d%3D%22M490%20218%20Q508%20328%20534%20396%22%2F%3E%3C%2Fg%3E%3Cellipse%20cx%3D%22390%22%20cy%3D%22345%22%20rx%3D%2268%22%20ry%3D%2278%22%20fill%3D%22%23e2e8f0%22%20fill-opacity%3D%220.32%22%2F%3E%3Ctext%20x%3D%2228%22%20y%3D%2242%22%20fill%3D%22%2394a3b8%22%20font-family%3D%22monospace%22%20font-size%3D%2218%22%3EZERVY%20VET%20DEMO%20%7C%20LAT%20THORAX%20X-RAY%3C%2Ftext%3E%3Ctext%20x%3D%2228%22%20y%3D%2268%22%20fill%3D%22%235eead4%22%20font-family%3D%22monospace%22%20font-size%3D%2215%22%3EHN-0001%20MALI%20%7C%204.5kg%20%7C%20kVp%2064%20mAs%204.0%3C%2Ftext%3E%3Ctext%20x%3D%22720%22%20y%3D%22560%22%20fill%3D%22%23f8fafc%22%20font-family%3D%22monospace%22%20font-size%3D%2228%22%20font-weight%3D%22bold%22%3ER%3C%2Ftext%3E%3C%2Fsvg%3E',
      now()
    );
  end if;

  if not exists (select 1 from public.lab_results where pet_id = v_pet2) then
    insert into public.lab_results (visit_id, pet_id, lab_type, results_json, summary, performed_at)
    values
      (v_vis_ipd, v_pet2, 'chemistry', '{"BUN": 42, "CREA": 2.9, "SDMA": 18, "GLU": 128, "TP": 8.6, "ALB": 3.4}'::jsonb, 'แมวมีภาวะขาดน้ำ ค่าไต BUN/CREA/SDMA สูงกว่าเกณฑ์ปกติ', now() - interval '2 days'),
      (v_vis_ipd, v_pet2, 'chemistry', '{"BUN": 31, "CREA": 2.1, "SDMA": 13, "GLU": 108, "TP": 7.4, "ALB": 3.2}'::jsonb, 'หลังให้น้ำเกลือ 24 ชม. ค่าไตลดลงกลับเข้าสู่เกณฑ์ปกติของแมว', now());
  end if;

  -- 16.1 ใบยินยอมการผ่าตัดตัวอย่าง (Consent Forms)
  if v_vis_prog is not null and not exists (select 1 from public.consent_forms where visit_id = v_vis_prog) then
    insert into public.consent_forms (visit_id, pet_id, owner_id, form_type, title, terms_text, signer_name, signature_data_url)
    values (
      v_vis_prog,
      v_pet1,
      v_own1,
      'surgery',
      'หนังสือยินยอมให้ทำการผ่าตัดและวางยาสลบ',
      'ข้าพเจ้าในฐานะเจ้าของสัตว์ ยินยอมให้สัตวแพทย์ดำเนินการรักษาและวางยาสลบตามความจำเป็น',
      'คุณสมชาย ใจดี',
      'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20260%2080%22%3E%3Cpath%20d%3D%22M18%2058%20C32%2020%2C%2048%2018%2C%2044%2048%20C42%2062%2C%2062%2028%2C%2076%2044%20C84%2054%2C%2096%2030%2C%20112%2042%20C128%2054%2C%20144%2022%2C%20162%2042%20C178%2056%2C%20205%2034%2C%20242%2044%22%20fill%3D%22none%22%20stroke%3D%22%23042130%22%20stroke-width%3D%223%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E'
    );
  end if;

  -- 17. ประวัติวัคซีน (Vaccine Records - ใช้โชว์ในรายงานวัคซีนครบกำหนดและ /portal/HN-0001)
  if not exists (select 1 from public.vaccine_records where pet_id = v_pet1) then
    insert into public.vaccine_records (pet_id, visit_id, vaccine_name, protocol_type, dose_number, administered_date, next_due_date, lot_no, vet_name)
    values
      (v_pet1, v_vis_billed, 'วัคซีนรวมสุนัข 5 โรค', 'vaccine', 'กระตุ้นประจำปี', current_date - 350, current_date + 15, 'LOT-VAC-2501', 'สพ.ญ.พิมพ์ชนก (ว.4512)'),
      (v_pet1, v_vis_billed, 'ป้องกันเห็บหมัดและพยาธิหนอนหัวใจ', 'tick_flea', 'รายเดือน', current_date - 20, current_date + 10, 'LOT-TF-2601', 'สพ.ญ.พิมพ์ชนก (ว.4512)'),
      (v_pet3, v_vis_ready, 'วัคซีนพิษสุนัขบ้า', 'vaccine', 'เข็มที่ 1', current_date, current_date + 365, 'LOT-RAB-2604', 'สพ.ญ.พิมพ์ชนก (ว.4512)');
  end if;

  -- ลายเซ็นสัตวแพทย์ตัวอย่าง (Demo Signature) สำหรับแสดงบน /portal/HN-0001 และ /portal/HN-0003
  if v_vis_billed is not null and not exists (select 1 from public.visit_attachments where visit_id = v_vis_billed and caption like 'ลายเซ็นสัตวแพทย์%') then
    insert into public.visit_attachments (visit_id, file_url, file_type, caption)
    values (
      v_vis_billed,
      'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20260%2080%22%3E%3Cpath%20d%3D%22M18%2058%20C32%2020%2C%2048%2018%2C%2044%2048%20C42%2062%2C%2062%2028%2C%2076%2044%20C84%2054%2C%2096%2030%2C%20112%2042%20C128%2054%2C%20144%2022%2C%20162%2042%20C178%2056%2C%20205%2034%2C%20242%2044%22%20fill%3D%22none%22%20stroke%3D%22%23042130%22%20stroke-width%3D%223%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M26%2066%20Q130%2056%20234%2064%22%20fill%3D%22none%22%20stroke%3D%22%230F766E%22%20stroke-width%3D%221.5%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fsvg%3E',
      'other',
      'ลายเซ็นสัตวแพทย์: สพ.ญ.พิมพ์ชนก (ว.4512)'
    );
  end if;
  if v_vis_ready is not null and not exists (select 1 from public.visit_attachments where visit_id = v_vis_ready and caption like 'ลายเซ็นสัตวแพทย์%') then
    insert into public.visit_attachments (visit_id, file_url, file_type, caption)
    values (
      v_vis_ready,
      'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20260%2080%22%3E%3Cpath%20d%3D%22M18%2058%20C32%2020%2C%2048%2018%2C%2044%2048%20C42%2062%2C%2062%2028%2C%2076%2044%20C84%2054%2C%2096%2030%2C%20112%2042%20C128%2054%2C%20144%2022%2C%20162%2042%20C178%2056%2C%20205%2034%2C%20242%2044%22%20fill%3D%22none%22%20stroke%3D%22%23042130%22%20stroke-width%3D%223%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M26%2066%20Q130%2056%20234%2064%22%20fill%3D%22none%22%20stroke%3D%22%230F766E%22%20stroke-width%3D%221.5%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fsvg%3E',
      'other',
      'ลายเซ็นสัตวแพทย์: สพ.ญ.พิมพ์ชนก (ว.4512)'
    );
  end if;

  -- 18. ใบประเมินค่ารักษา (Treatment Estimates)
  insert into public.treatment_estimates (branch_id, estimate_no, visit_id, pet_id, owner_id, title, items_json, total_amount, status)
  values (
    v_br_hq,
    'EST-DEMO-001',
    v_vis_ipd,
    v_pet2,
    v_own1,
    'ประเมินค่าห้อง IPD และน้ำเกลือ 2 คืน',
    '[{"item_name":"ค่าห้องสัตว์ป่วยใน IPD (2 คืน)","quantity":2,"unit":"คืน","unit_price":600,"total_price":1200},{"item_name":"ชุดน้ำเกลือ IV Fluid + ยาฉีด","quantity":1,"unit":"ชุด","unit_price":850,"total_price":850}]'::jsonb,
    2050,
    'approved'
  )
  on conflict (estimate_no) do nothing;

  -- 19. ปิดกะลิ้นชัก (Shift Closings)
  if not exists (select 1 from public.shift_closings where shift_name = 'กะเย็น (ตัวอย่าง)') then
    insert into public.shift_closings (branch_id, closing_date, shift_name, closed_by, system_cash, actual_cash, cash_variance, system_transfer, system_card, total_expenses, note)
    values (v_br_hq, current_date - 1, 'กะเย็น (ตัวอย่าง)', 'คุณพลอย (เคาน์เตอร์)', 1425, 1425, 0, 549, 0, 1200, 'ยอดเงินสดตรงตามระบบ');
  end if;

  -- 20. ใบสั่งซื้อสินค้า (Purchase Orders)
  insert into public.purchase_orders (branch_id, po_no, supplier_name, status, total_cost, note, created_by)
  values (v_br_hq, 'PO-DEMO-001', 'บจก. เวชภัณฑ์สัตว์ไทย', 'ordered', 3600, 'สั่งเติมสต็อกวัคซีนและยาที่ใกล้หมด', 'น.สพ.ธนกร (ผู้บริหาร)')
  on conflict (po_no) do nothing;

  select id into v_po1 from public.purchase_orders where po_no = 'PO-DEMO-001';
  if v_po1 is not null and not exists (select 1 from public.purchase_order_items where po_id = v_po1) then
    insert into public.purchase_order_items (po_id, product_id, item_name, qty_ordered, unit, unit_cost, total_cost)
    values
      (v_po1, v_prod_vac1, 'วัคซีนรวมสุนัข 5 โรค', 10, 'เข็ม', 180, 1800),
      (v_po1, v_prod_med2, 'Meloxicam Suspension 1.5mg/ml', 150, 'cc', 12, 1800);
  end if;

  -- 21. เอกสารบัญชีและภาษี VAT 7% (ใบลดหนี้, ภาษีซื้อ, 50 ทวิ)
  insert into public.tax_credit_notes (branch_id, cn_no, invoice_id, ref_invoice_no, customer_name, customer_tax_id, reason, before_vat, vat_amount, total_amount)
  values (v_br_hq, 'CN-DEMO-001', v_inv2, 'INV-DEMO-002', 'คุณสุนิสา รักสัตว์', null, 'คืนค่ายาที่ไม่ได้ใช้บางรายการ', 186.92, 13.08, 200)
  on conflict (cn_no) do nothing;

  if not exists (select 1 from public.purchase_tax_records where tax_invoice_no = 'SIV-DEMO-001') then
    insert into public.purchase_tax_records (branch_id, tax_date, tax_invoice_no, vendor_name, vendor_tax_id, description, before_vat, vat_amount, total_amount)
    values
      (v_br_hq, current_date, 'SIV-DEMO-001', 'บจก. เวชภัณฑ์สัตว์ไทย', '0105558009911', 'สั่งซื้อวัคซีนรวมและยาปฏิชีวนะ', 4200, 294, 4494),
      (v_br_hq, current_date - 2, 'SIV-DEMO-002', 'บจก. สยามเพ็ทฟู้ด ซัพพลาย', '0105561004422', 'สั่งซื้ออาหารสัตว์สูตรประกอบการรักษา', 2800, 196, 2996);
  end if;

  -- ค่าใช้จ่ายทั่วไป (Non-VAT) สำหรับแท็บค่าใช้จ่ายทั่วไป
  if not exists (select 1 from public.purchase_tax_records where tax_invoice_no = 'EXP-DEMO-001') then
    insert into public.purchase_tax_records (branch_id, tax_date, tax_invoice_no, vendor_name, vendor_tax_id, description, before_vat, vat_amount, total_amount)
    values
      (v_br_hq, current_date - 1, 'EXP-DEMO-001', 'ทีมงานประจำคลินิก', null, '[เงินเดือน / ค่าแรงพนักงาน] ค่าแรงและค่ามือประจำงวด', 32000, 0, 32000),
      (v_br_hq, current_date - 3, 'EXP-DEMO-002', 'เจ้าของอาคารพาณิชย์', null, '[ค่าเช่าสถานที่] ค่าเช่าอาคารคลินิกประจำเดือน', 18000, 0, 18000),
      (v_br_hq, current_date - 2, 'EXP-DEMO-003', 'การไฟฟ้าส่วนภูมิภาค', null, '[ค่าน้ำ / ค่าไฟฟ้า / อินเทอร์เน็ต] ค่าไฟฟ้าประจำเดือน', 4850, 0, 4850);
  end if;

  insert into public.wht_certificates (branch_id, cert_no, payment_date, form_type, payee_name, payee_tax_id, payee_address, income_type, gross_amount, wht_rate, wht_amount)
  values
    (v_br_hq, 'WHT-DEMO-001', current_date, 'pnd3', 'สพ.ญ.พิมพ์ชนก วงศ์สุวรรณ', '1100800543210', '55/2 ถ.พระราม 9 กรุงเทพฯ', 'ค่าวิชาชีพอิสระ (สัตวแพทย์พาร์ตไทม์)', 6000, 3, 180),
    (v_br_hq, 'WHT-DEMO-002', current_date - 1, 'pnd53', 'บจก. เอ็นพี แอร์แอนด์เซอร์วิส', '0105560012345', '77 ถ.สุขุมวิท กรุงเทพฯ', 'ค่าจ้างบริการล้างและซ่อมบำรุงเครื่องปรับอากาศ', 3000, 3, 90)
  on conflict (cert_no) do nothing;

  -- 22.1 สติ๊กเกอร์วัคซีนตัวอย่าง + แพ็กเกจ/คอร์สเติมล่วงหน้า (Phase 3, เช็กตารางก่อนใส่เพื่อรันได้ปลอดภัย)
  if v_vis_billed is not null and not exists (select 1 from public.visit_attachments where visit_id = v_vis_billed and caption like 'สติ๊กเกอร์วัคซีน%') then
    insert into public.visit_attachments (visit_id, file_url, file_type, caption)
    values (
      v_vis_billed,
      'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20320%20140%22%3E%3Crect%20width%3D%22320%22%20height%3D%22140%22%20rx%3D%2214%22%20fill%3D%22%23042130%22%2F%3E%3Crect%20x%3D%2210%22%20y%3D%2210%22%20width%3D%22300%22%20height%3D%22120%22%20rx%3D%2210%22%20fill%3D%22%23FFFFFF%22%2F%3E%3Crect%20x%3D%2210%22%20y%3D%2210%22%20width%3D%22300%22%20height%3D%2236%22%20rx%3D%2210%22%20fill%3D%22%230F766E%22%2F%3E%3Ctext%20x%3D%2224%22%20y%3D%2234%22%20fill%3D%22%23FFFFFF%22%20font-family%3D%22sans-serif%22%20font-size%3D%2216%22%20font-weight%3D%22bold%22%3EDHPPi%2FL%205-Way%20Vaccine%3C%2Ftext%3E%3Ctext%20x%3D%2224%22%20y%3D%2272%22%20fill%3D%22%23042130%22%20font-family%3D%22sans-serif%22%20font-size%3D%2215%22%20font-weight%3D%22bold%22%3ELOT%3A%20LOT-VAC-2501%3C%2Ftext%3E%3Ctext%20x%3D%2224%22%20y%3D%2296%22%20fill%3D%22%23535862%22%20font-family%3D%22sans-serif%22%20font-size%3D%2213%22%3EEXP%3A%202027-06-30%20%7C%201%20Dose%20SC%3C%2Ftext%3E%3C%2Fsvg%3E',
      'photo',
      'สติ๊กเกอร์วัคซีนรวมสุนัข 5 โรค (LOT-VAC-2501)'
    );
  end if;

  if to_regclass('public.service_packages') is not null then
    if not exists (select 1 from public.service_packages where name = 'คอร์สอาบน้ำ-ตัดขนสุดคุ้ม (10 ครั้ง)') then
      insert into public.service_packages (branch_id, name, category, total_credits, price, validity_days, description, is_active)
      values
        (v_br_hq, 'คอร์สอาบน้ำ-ตัดขนสุดคุ้ม (10 ครั้ง)', 'grooming', 10, 3900, 365, 'เฉลี่ยครั้งละ 390 บาท ใช้ได้ทั้งสุนัขเล็กและกลาง', true),
        (v_br_hq, 'แพ็กเกจวัคซีนลูกสุนัขครบปี (4 เข็ม)', 'vaccine', 4, 1500, 365, 'รวมตรวจร่างกายก่อนฉีดทุกครั้ง', true),
        (v_br_hq, 'คอร์สฝากเลี้ยงรายวัน (5 คืน)', 'boarding', 5, 1600, 180, 'ห้องปรับอากาศแยกโซนสุนัข/แมว', true);
    end if;

    if not exists (select 1 from public.pet_package_wallets where owner_id = v_own1 and package_name = 'คอร์สอาบน้ำ-ตัดขนสุดคุ้ม (10 ครั้ง)') then
      insert into public.pet_package_wallets (branch_id, package_id, owner_id, pet_id, package_name, category, total_credits, remaining_credits, price_paid, payment_method, expires_at, status, note, sold_by)
      values (
        v_br_hq,
        (select id from public.service_packages where name = 'คอร์สอาบน้ำ-ตัดขนสุดคุ้ม (10 ครั้ง)' limit 1),
        v_own1,
        v_pet1,
        'คอร์สอาบน้ำ-ตัดขนสุดคุ้ม (10 ครั้ง)',
        'grooming',
        10,
        7,
        3900,
        'transfer',
        current_date + 325,
        'active',
        'ใช้ไปแล้ว 3 ครั้ง ล่าสุดตัดทรงหน้ากลม',
        'คุณพลอย (เคาน์เตอร์)'
      );
    end if;
  end if;

  -- 22.2 ประวัติแจ้งเตือน LINE ตัวอย่าง (Notification Logs)
  if not exists (select 1 from public.notification_logs where ref_type = 'appointment_auto') then
    insert into public.notification_logs (channel, recipient, message, ref_type, status)
    values
      ('line', 'คุณสมชาย ใจดี', 'แจ้งเตือนนัดหมาย: น้องมะลิ ติดตามอาการไข้วันนี้ เวลา 14:00 น.', 'appointment_auto', 'sent'),
      ('line', 'คุณสุนิสา รักสัตว์', 'แจ้งเตือนอาบน้ำ-ตัดขน: น้องถุงทอง มีนัดวันนี้ เวลา 16:00 น.', 'appointment_auto', 'sent');
  end if;

  -- 22. บันทึกประวัติการใช้งาน (Audit Logs)
  if not exists (select 1 from public.audit_logs where action = 'demo_seed') then
    insert into public.audit_logs (branch_id, action, entity_type, performed_by, role, details)
    values (v_br_hq, 'demo_seed', 'system', 'น.สพ.ธนกร (ผู้บริหาร)', 'admin', 'สร้างชุดข้อมูล Demo ครบทุกหมวดหมู่สำหรับทดสอบระบบ');
  end if;

  -- 23. อัปเดตวันที่ของข้อมูล Demo เดิมให้เป็น "วันนี้" เสมอ (เพื่อให้แสดงครบในหน้าคิววันนี้และ Dashboard)
  update public.visits
  set created_at = now(), updated_at = now()
  where visit_no in ('VN-DEMO-001', 'VN-DEMO-002', 'VN-DEMO-003', 'VN-DEMO-004', 'VN-DEMO-005');

  update public.invoices
  set issued_at = now(), created_at = now()
  where invoice_no = 'INV-DEMO-001';

  update public.invoices
  set issued_at = now() - interval '1 day', created_at = now() - interval '1 day'
  where invoice_no in ('INV-DEMO-002', 'INV-DEMO-003');

  update public.appointments
  set appointment_date = current_date
  where reason in ('ติดตามอาการไข้และตรวจร่างกายซ้ำ', 'อาบน้ำ-ตัดขนแพ็กเกจสปา');

  update public.online_bookings
  set preferred_date = current_date + 1, status = 'pending'
  where owner_name in ('คุณภัทราพร จันทร์เพ็ญ', 'คุณวรพล สุขสันต์');

  update public.grooming_orders
  set created_at = now()
  where queue_no in ('G-DEMO-01', 'G-DEMO-02', 'G-DEMO-03');

  update public.daily_expenses
  set expense_date = current_date
  where description in ('ซื้อสำลี แอลกอฮอล์ และผ้าก๊อซเพิ่ม', 'ค่าน้ำดื่มและของใช้เคาน์เตอร์');

  update public.purchase_tax_records
  set tax_date = current_date
  where tax_invoice_no in ('SIV-DEMO-001', 'EXP-DEMO-001');
end $$;
