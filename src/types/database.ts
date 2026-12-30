export type StaffRole = "admin" | "vet" | "reception" | "groomer";
export type MemberTier = "standard" | "silver" | "vip";
export type PetSpecies = "dog" | "cat" | "exotic" | "other";
export type PetGender = "male" | "female" | "unknown";
export type PetStatus = "active" | "deceased";
export type ProductCategory =
  | "medicine"
  | "vaccine"
  | "supply"
  | "service"
  | "food"
  | "grooming"
  | "boarding";
export type StockMovementType = "in" | "out_visit" | "adjust" | "return" | "expired";
export type VisitType = "opd" | "ipd" | "vaccination" | "grooming" | "boarding";
export type VisitStatus =
  | "waiting"
  | "in_progress"
  | "ready_for_payment"
  | "billed"
  | "cancelled";
export type AttachmentFileType = "photo" | "xray" | "lab_pdf" | "other";
export type PaymentMethod = "cash" | "transfer" | "credit_card" | "mixed";
export type PaymentStatus = "unpaid" | "partial" | "paid" | "refunded" | "void";
export type DepositTransactionType = "deposit_in" | "deposit_use" | "refund";
export type AppointmentQueueType = "medical" | "vaccine" | "grooming" | "boarding";
export type AppointmentStatus =
  | "scheduled"
  | "confirmed"
  | "arrived"
  | "completed"
  | "no_show"
  | "cancelled";
export type CageZone = "dog_s" | "dog_l" | "cat" | "isolation" | "ipd";
export type CageStatus = "available" | "occupied" | "cleaning";
export type BoardingStatus = "active" | "checked_out" | "cancelled";
export type GroomingStatus =
  | "waiting"
  | "bathing"
  | "drying"
  | "ready"
  | "completed"
  | "cancelled";
export type IpdStatus = "admitted" | "discharged" | "deceased";
export type CareShift = "morning" | "afternoon" | "night";
export type LabType =
  | "cbc"
  | "chemistry"
  | "urinalysis"
  | "blood_parasite"
  | "xray"
  | "ultrasound"
  | "other";
export type ConsentFormType = "surgery" | "anesthesia" | "ipd_admit" | "euthanasia" | "general";
export type VaccineProtocolType = "vaccine" | "deworming" | "tick_flea" | "heartworm";
export type BookingStatus = "pending" | "approved" | "rejected";
export type EstimateStatus = "draft" | "approved" | "converted" | "rejected";
export type PurchaseOrderStatus = "draft" | "ordered" | "received" | "cancelled";
export type CommissionCalcType = "percent" | "fixed_per_unit" | "fixed_per_case";
export type CommissionCategory = "all" | ProductCategory;
export type DrugControlClass = "general" | "dangerous" | "special_control";
export type ClinicMode = "compact" | "full";
export type DsrRequestType =
  | "access"
  | "rectify"
  | "erase"
  | "restrict"
  | "withdraw_consent"
  | "portability";
export type DsrRequestStatus =
  | "pending"
  | "verifying"
  | "in_progress"
  | "completed"
  | "rejected";

export interface Branch {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ClinicSettings {
  id: string;
  clinic_name: string;
  tax_id: string | null;
  promptpay_id: string | null;
  bank_name?: string | null;
  bank_account_name?: string | null;
  bank_account_no?: string | null;
  phone: string | null;
  address: string | null;
  line_oa_id: string | null;
  logo_url?: string | null;
  hidden_modules?: string[] | null;
  clinic_mode?: ClinicMode | null;
  updated_at: string;
}

export interface StaffProfile {
  id: string;
  branch_id: string | null;
  auth_user_id?: string | null;
  login_username?: string | null;
  full_name: string;
  role: StaffRole;
  pin_code: string;
  commission_percent: number;
  is_active: boolean;
  created_at: string;
}

export interface StaffCommissionRule {
  id: string;
  staff_id: string;
  item_label: string;
  category: CommissionCategory;
  keyword: string | null;
  calc_type: CommissionCalcType;
  rate_value: number;
  created_at: string;
}

export interface Owner {
  id: string;
  branch_id?: string | null;
  member_code: string;
  full_name: string;
  phone: string;
  line_id: string | null;
  line_user_id?: string | null;
  tax_id?: string | null;
  address: string | null;
  member_tier: MemberTier;
  discount_percent: number;
  deposit_balance: number;
  created_at: string;
  updated_at: string;
}

export interface PosParkedBill {
  id: string;
  branch_id: string | null;
  label: string;
  owner_id: string | null;
  price_tier: string;
  custom_discount_pct: string;
  extra_discount: string;
  items_json: Array<Record<string, unknown>>;
  parked_by: string | null;
  parked_at: string;
  created_at: string;
}

export interface Pet {
  id: string;
  owner_id: string;
  hn_code: string;
  name: string;
  species: PetSpecies;
  breed: string | null;
  gender: PetGender | null;
  is_neutered: boolean;
  dob: string | null;
  weight_kg: number | null;
  allergies: string | null;
  photo_url: string | null;
  status: PetStatus;
  deceased_at?: string | null;
  passport_token?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  branch_id?: string | null;
  sku: string;
  barcode?: string | null;
  name: string;
  category: ProductCategory;
  base_unit: string;
  pack_unit: string | null;
  conversion_rate: number;
  cost_price: number;
  sell_price: number;
  stock_qty: number;
  reorder_point: number;
  is_track_stock: boolean;
  default_usage_instruction: string | null;
  drug_control_class?: DrugControlClass | null;
  fda_reg_no?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductBatch {
  id: string;
  product_id: string;
  lot_no: string;
  expiry_date: string;
  qty_remaining: number;
  cost_price: number;
  created_at: string;
}

export interface StockMovement {
  id: string;
  product_id: string;
  batch_id: string | null;
  movement_type: StockMovementType;
  qty_change: number;
  ref_type: string | null;
  ref_id: string | null;
  note: string | null;
  created_at: string;
}

export interface Visit {
  id: string;
  branch_id?: string | null;
  visit_no: string;
  pet_id: string;
  owner_id: string;
  vet_staff_id?: string | null;
  vet_name: string | null;
  visit_type: VisitType;
  status: VisitStatus;
  chief_complaint: string | null;
  weight_kg: number | null;
  temp_c: number | null;
  heart_rate: number | null;
  resp_rate: number | null;
  subjective: string | null;
  objective: string | null;
  assessment: string | null;
  plan: string | null;
  diagnosis: string | null;
  next_visit_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface VisitAttachment {
  id: string;
  visit_id: string;
  file_url: string;
  file_type: AttachmentFileType;
  caption: string | null;
  created_at: string;
}

export interface VisitItem {
  id: string;
  visit_id: string;
  product_id: string | null;
  item_name: string;
  category: ProductCategory;
  quantity: number;
  unit: string;
  unit_price: number;
  discount_amount: number;
  total_price: number;
  usage_instruction: string | null;
  dosage_note: string | null;
  created_at: string;
}

export interface PaymentBreakdown {
  cash: number;
  transfer: number;
  credit_card: number;
}

export interface Invoice {
  id: string;
  branch_id?: string | null;
  invoice_no: string;
  visit_id: string | null;
  owner_id: string;
  subtotal: number;
  member_discount: number;
  extra_discount: number;
  vat_amount: number;
  grand_total: number;
  deposit_used: number;
  paid_amount: number;
  payment_method: PaymentMethod;
  payment_breakdown?: PaymentBreakdown | null;
  payment_status: PaymentStatus;
  receipt_type: string;
  slip_url?: string | null;
  void_reason?: string | null;
  issued_by?: string | null;
  issued_at: string;
  created_at: string;
}

export interface OwnerDeposit {
  id: string;
  owner_id: string;
  amount: number;
  transaction_type: DepositTransactionType;
  ref_invoice_id: string | null;
  payment_method: string;
  note: string | null;
  created_at: string;
}

export interface DailyExpense {
  id: string;
  branch_id?: string | null;
  expense_date: string;
  category: string;
  description: string;
  amount: number;
  payment_method: string;
  created_at: string;
}

export interface Appointment {
  id: string;
  branch_id?: string | null;
  pet_id: string;
  owner_id: string;
  appointment_date: string;
  appointment_time: string | null;
  queue_type: AppointmentQueueType;
  reason: string | null;
  status: AppointmentStatus;
  reminder_sent: boolean;
  created_at: string;
}

export interface Cage {
  id: string;
  branch_id?: string | null;
  cage_code: string;
  zone: CageZone;
  daily_rate: number;
  status: CageStatus;
  notes: string | null;
  created_at: string;
}

export interface BoardingStay {
  id: string;
  branch_id?: string | null;
  pet_id: string;
  owner_id: string;
  cage_id: string;
  visit_id: string | null;
  check_in_at: string;
  expected_check_out_at: string;
  actual_check_out_at: string | null;
  daily_rate: number;
  feeding_note: string | null;
  status: BoardingStatus;
  created_at: string;
}

export interface GroomingOrder {
  id: string;
  branch_id?: string | null;
  queue_no: string;
  pet_id: string;
  owner_id: string;
  visit_id: string | null;
  groomer_staff_id?: string | null;
  groomer_name?: string | null;
  service_details: string;
  special_note: string | null;
  estimated_price: number;
  notified_ready?: boolean;
  status: GroomingStatus;
  created_at: string;
}

export interface IpdAdmission {
  id: string;
  branch_id?: string | null;
  visit_id: string;
  pet_id: string;
  cage_id: string | null;
  primary_vet_name: string | null;
  admitted_at: string;
  discharged_at: string | null;
  status: IpdStatus;
  treatment_plan: string | null;
  created_at: string;
}

export interface IpdCareLog {
  id: string;
  admission_id: string;
  log_time: string;
  shift: CareShift;
  temp_c: number | null;
  heart_rate: number | null;
  resp_rate: number | null;
  appetite: string | null;
  urination: string | null;
  defecation: string | null;
  treatment_given: string | null;
  handover_note: string | null;
  recorded_by_name: string | null;
  created_at: string;
}

export interface LabResult {
  id: string;
  visit_id: string;
  pet_id: string;
  lab_type: LabType;
  results_json: Record<string, unknown>;
  summary: string | null;
  attachment_url: string | null;
  performed_at: string;
  created_at: string;
}

export interface BundleItemTemplate {
  item_name: string;
  category: ProductCategory;
  quantity: number;
  unit: string;
  unit_price: number;
  usage_instruction?: string;
}

export interface TreatmentBundle {
  id: string;
  name: string;
  category: string;
  diagnosis_template: string | null;
  soap_subjective: string | null;
  soap_objective: string | null;
  soap_assessment: string | null;
  soap_plan: string | null;
  items_json: BundleItemTemplate[];
  created_at: string;
}

export interface ConsentForm {
  id: string;
  visit_id: string | null;
  pet_id: string;
  owner_id: string;
  form_type: ConsentFormType;
  title: string;
  terms_text: string;
  signer_name: string;
  signature_data_url: string;
  signed_at: string;
  created_at: string;
}

export interface VaccineRecord {
  id: string;
  pet_id: string;
  visit_id: string | null;
  vaccine_name: string;
  protocol_type: VaccineProtocolType;
  dose_number: string | null;
  administered_date: string;
  next_due_date: string | null;
  lot_no: string | null;
  vet_name: string | null;
  created_at: string;
}

export interface OnlineBooking {
  id: string;
  branch_id: string | null;
  owner_name: string;
  phone: string;
  line_id: string | null;
  pet_name: string;
  species: PetSpecies;
  preferred_date: string;
  preferred_time: string | null;
  service_type: AppointmentQueueType;
  symptoms: string | null;
  status: BookingStatus;
  created_at: string;
}

export interface NotificationLog {
  id: string;
  channel: "line" | "sms";
  recipient: string;
  message: string;
  ref_type: string | null;
  ref_id: string | null;
  status: "sent" | "simulated" | "failed";
  error_message: string | null;
  created_at: string;
}

export interface EstimateLineItem {
  item_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  total_price: number;
}

export interface TreatmentEstimate {
  id: string;
  branch_id: string | null;
  estimate_no: string;
  visit_id: string | null;
  pet_id: string;
  owner_id: string;
  title: string;
  items_json: EstimateLineItem[];
  total_amount: number;
  status: EstimateStatus;
  approved_by_name: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface ShiftClosing {
  id: string;
  branch_id: string | null;
  closing_date: string;
  shift_name: string;
  closed_by: string;
  system_cash: number;
  actual_cash: number;
  cash_variance: number;
  system_transfer: number;
  system_card: number;
  total_expenses: number;
  note: string | null;
  created_at: string;
}

export interface PurchaseOrder {
  id: string;
  branch_id: string | null;
  po_no: string;
  supplier_name: string;
  status: PurchaseOrderStatus;
  total_cost: number;
  note: string | null;
  created_by: string | null;
  received_at: string | null;
  created_at: string;
}

export interface PurchaseOrderItem {
  id: string;
  po_id: string;
  product_id: string | null;
  item_name: string;
  qty_ordered: number;
  unit: string;
  unit_cost: number;
  total_cost: number;
}

export interface AuditLog {
  id: string;
  branch_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  performed_by: string;
  role: string | null;
  details: string | null;
  auth_uid?: string | null;
  source?: "app" | "db_trigger" | string;
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
  created_at: string;
}

export interface TaxCreditNote {
  id: string;
  branch_id: string | null;
  cn_no: string;
  invoice_id: string | null;
  ref_invoice_no: string;
  customer_name: string;
  customer_tax_id: string | null;
  reason: string;
  before_vat: number;
  vat_amount: number;
  total_amount: number;
  issued_at: string;
  created_at: string;
}

export interface PurchaseTaxRecord {
  id: string;
  branch_id: string | null;
  tax_date: string;
  tax_invoice_no: string;
  vendor_name: string;
  vendor_tax_id: string | null;
  description: string | null;
  before_vat: number;
  vat_amount: number;
  total_amount: number;
  created_at: string;
}

export type WhtFormType = "pnd3" | "pnd53";

export interface WhtCertificate {
  id: string;
  branch_id: string | null;
  cert_no: string;
  payment_date: string;
  form_type: WhtFormType;
  payee_name: string;
  payee_tax_id: string;
  payee_address: string | null;
  income_type: string;
  gross_amount: number;
  wht_rate: number;
  wht_amount: number;
  created_at: string;
}

export type PackageCategory =
  | "vaccine"
  | "grooming"
  | "boarding"
  | "therapy"
  | "checkup"
  | "other";
export type WalletStatus = "active" | "exhausted" | "expired" | "cancelled";

export interface ServicePackage {
  id: string;
  branch_id?: string | null;
  name: string;
  category: PackageCategory;
  total_credits: number;
  price: number;
  validity_days: number;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface PetPackageWallet {
  id: string;
  branch_id?: string | null;
  package_id?: string | null;
  owner_id: string;
  pet_id?: string | null;
  package_name: string;
  category: PackageCategory;
  total_credits: number;
  remaining_credits: number;
  price_paid: number;
  payment_method: string;
  purchased_at: string;
  expires_at?: string | null;
  status: WalletStatus;
  note?: string | null;
  sold_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface PackageUsageLog {
  id: string;
  wallet_id: string;
  pet_id?: string | null;
  visit_id?: string | null;
  credits_used: number;
  balance_after: number;
  note?: string | null;
  used_by?: string | null;
  used_at: string;
}

export interface DsrRequest {
  id: string;
  ref_code: string;
  request_type: DsrRequestType;
  full_name: string;
  phone: string;
  email: string | null;
  pet_hn_code: string | null;
  details: string;
  status: DsrRequestStatus;
  handled_by: string | null;
  response_note: string | null;
  due_date: string;
  created_at: string;
  updated_at: string;
}
