-- ============================================================================
-- RESET CLEAN BASE: ล้างข้อมูล Demo / ทดสอบทั้งหมดออกก่อนเปิดใช้งานคลินิกจริง
-- สิ่งที่ "เก็บไว้ให้" ไม่ถูกลบ:
--   - clinic_settings (ชื่อคลินิก, โลโก้, เลขผู้เสียภาษี, เลขบัญชีบริษัท, พร้อมเพย์)
--   - branches (สาขาคลินิก)
--   - staff_profiles & staff_commission_rules (บุคลากร, PIN, กฎค่ามือ)
--   - cages (ผังกรงฝากเลี้ยงและกรง IPD - รีเซ็ตสถานะเป็น 'available' ว่างทุกกรง)
--   - treatment_bundles (ชุดรักษา 1 คลิก)
-- ============================================================================

truncate table
  public.tax_credit_notes,
  public.purchase_tax_records,
  public.wht_certificates,
  public.purchase_order_items,
  public.purchase_orders,
  public.shift_closings,
  public.treatment_estimates,
  public.notification_logs,
  public.online_bookings,
  public.vaccine_records,
  public.consent_forms,
  public.lab_results,
  public.ipd_care_logs,
  public.ipd_admissions,
  public.grooming_orders,
  public.boarding_stays,
  public.appointments,
  public.daily_expenses,
  public.owner_deposits,
  public.invoices,
  public.visit_items,
  public.visit_attachments,
  public.visits,
  public.stock_movements,
  public.product_batches,
  public.pets,
  public.owners,
  public.audit_logs
restart identity cascade;

-- รีเซ็ตกรงทั้งหมดให้เป็น "ว่าง" (available)
update public.cages set status = 'available';

-- (ทางเลือก) หากต้องการล้างรายการสินค้า/ยาทั้งหมดเพื่อคีย์ใหม่เองด้วย ให้เอา -- ข้างหน้าบรรทัดล่างออก:
-- truncate table public.products restart identity cascade;
