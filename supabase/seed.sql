-- ข้อมูลเริ่มต้นครบทุกฟีเจอร์สำหรับระบบคลินิกรักษาสัตว์

insert into public.branches (code, name, phone, address)
values
  ('HQ', 'สาขาสำนักงานใหญ่ (สุขุมวิท)', '02-111-2233', '123 ถ.สุขุมวิท กรุงเทพฯ'),
  ('BR2', 'สาขาลาดพร้าว', '02-444-5566', '456 ถ.ลาดพร้าว กรุงเทพฯ')
on conflict (code) do nothing;

insert into public.clinic_settings (clinic_name, tax_id, promptpay_id, phone, address, line_oa_id)
select 'VetClinic คลินิกรักษาสัตว์', '0105566001234', '0812345678', '02-111-2233', '123 ถ.สุขุมวิท กรุงเทพฯ', '@vetclinic'
where not exists (select 1 from public.clinic_settings);

insert into public.staff_profiles (full_name, role, pin_code, commission_percent)
select * from (values
  ('น.สพ.ธนกร (ผู้บริหาร)', 'admin', '0000', 0::numeric),
  ('สพ.ญ.พิมพ์ชนก (สัตวแพทย์)', 'vet', '1111', 10::numeric),
  ('คุณพลอย (เคาน์เตอร์)', 'reception', '2222', 0::numeric),
  ('คุณต้น (ช่างอาบน้ำ)', 'groomer', '3333', 20::numeric)
) as v(full_name, role, pin_code, commission_percent)
where not exists (select 1 from public.staff_profiles);

insert into public.owners (member_code, full_name, phone, line_id, address, member_tier, discount_percent, deposit_balance)
values
  ('MEM-0001', 'สมชาย ใจดี', '081-234-5678', '@somchai', '12/4 ถ.สุขุมวิท กรุงเทพฯ', 'vip', 10, 1500),
  ('MEM-0002', 'สุนิสา รักสัตว์', '089-876-5432', '@sunisa', '88/9 ถ.ลาดพร้าว กรุงเทพฯ', 'silver', 5, 0)
on conflict (member_code) do nothing;

insert into public.products (sku, barcode, name, category, base_unit, pack_unit, conversion_rate, cost_price, sell_price, stock_qty, reorder_point, is_track_stock, default_usage_instruction)
values
  ('MED-001', '8850000001001', 'Amoxicillin 250mg', 'medicine', 'เม็ด', 'แผง', 10, 4, 15, 120, 30, true, 'ทานครั้งละ 1 เม็ด วันละ 2 ครั้ง หลังอาหาร'),
  ('MED-002', '8850000001002', 'Meloxicam Suspension 1.5mg/ml', 'medicine', 'cc', 'ขวด', 15, 12, 35, 45, 15, true, 'ป้อนวันละ 1 ครั้ง หลังอาหาร'),
  ('VAC-001', '8850000002001', 'วัคซีนรวมสุนัข 5 โรค', 'vaccine', 'เข็ม', 'กล่อง', 10, 180, 450, 8, 10, true, 'ฉีดเข้าใต้ผิวหนังปีละ 1 ครั้ง'),
  ('VAC-002', '8850000002002', 'วัคซีนพิษสุนัขบ้า', 'vaccine', 'เข็ม', 'กล่อง', 10, 60, 180, 25, 10, true, 'ฉีดกระตุ้นปีละ 1 ครั้ง'),
  ('SRV-001', null, 'ค่าตรวจร่างกายทั่วไป (OPD)', 'service', 'ครั้ง', null, 1, 0, 200, 0, 0, false, null),
  ('SRV-002', null, 'ค่าผ่าตัดทำหมันแมวเพศเมีย', 'service', 'ครั้ง', null, 1, 0, 1500, 0, 0, false, null)
on conflict (sku) do nothing;

insert into public.cages (cage_code, zone, daily_rate, status, notes)
values
  ('D-S01', 'dog_s', 350, 'available', 'กรงสุนัขเล็ก'),
  ('D-L01', 'dog_l', 500, 'available', 'กรงสุนัขใหญ่'),
  ('C-01', 'cat', 350, 'available', 'คอนโดแมว'),
  ('IPD-01', 'ipd', 600, 'available', 'กรงสัตว์ป่วยในพร้อมเสาน้ำเกลือ'),
  ('IPD-02', 'ipd', 600, 'available', 'กรงสัตว์ป่วยในห้องออกซิเจน')
on conflict (cage_code) do nothing;

insert into public.treatment_bundles (name, category, diagnosis_template, soap_subjective, soap_objective, soap_assessment, soap_plan, items_json)
select * from (values
  (
    'ชุดวัคซีนลูกสุนัขประจำปี',
    'vaccine',
    'Healthy for vaccination',
    'พามาฉีดวัคซีนประจำปี กินอาหารปกติ ร่าเริง',
    'T ปกติ เยื่อเมือกชมพู ไม่มีไข้ ต่อมน้ำเหลืองปกติ',
    'ร่างกายแข็งแรงพร้อมรับวัคซีน',
    'ฉีดวัคซีนรวม 5 โรค + พิษสุนัขบ้า งดอาบน้ำ 7 วัน',
    '[{"item_name":"ค่าตรวจร่างกายทั่วไป (OPD)","category":"service","quantity":1,"unit":"ครั้ง","unit_price":200},{"item_name":"วัคซีนรวมสุนัข 5 โรค","category":"vaccine","quantity":1,"unit":"เข็ม","unit_price":450},{"item_name":"วัคซีนพิษสุนัขบ้า","category":"vaccine","quantity":1,"unit":"เข็ม","unit_price":180}]'::jsonb
  ),
  (
    'ชุดทำหมันแมวเพศเมีย (OVH)',
    'surgery',
    'Elective OVH (Spay)',
    'งดน้ำงดอาหารครบ 8 ชั่วโมงก่อนผ่าตัด',
    'ตรวจร่างกายก่อนวางยาสลบ ปกติ',
    'พร้อมผ่าตัดทำหมัน',
    'ผ่าตัดทำหมัน จ่ายยาปฏิชีวนะ+ลดปวด ใส่คอลลาร์ นัดตัดไหม 7 วัน',
    '[{"item_name":"ค่าผ่าตัดทำหมันแมวเพศเมีย","category":"service","quantity":1,"unit":"ครั้ง","unit_price":1500},{"item_name":"Amoxicillin 250mg","category":"medicine","quantity":7,"unit":"เม็ด","unit_price":15,"usage_instruction":"ทานครั้งละ 0.5 เม็ด วันละ 2 ครั้ง หลังอาหาร"}]'::jsonb
  )
) as v(name, category, diagnosis_template, soap_subjective, soap_objective, soap_assessment, soap_plan, items_json)
where not exists (select 1 from public.treatment_bundles);
