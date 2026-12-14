export const PAYMENT_STATUS_TH: Record<string, string> = {
  unpaid: "รอชำระ",
  partial: "ชำระบางส่วน",
  paid: "ชำระแล้ว",
  refunded: "คืนเงินแล้ว",
  void: "ยกเลิกบิล",
};

export const PAYMENT_METHOD_TH: Record<string, string> = {
  cash: "เงินสด",
  transfer: "โอน / พร้อมเพย์",
  credit_card: "บัตรเครดิต",
  mixed: "ชำระผสม",
};

export const ESTIMATE_STATUS_TH: Record<string, string> = {
  draft: "ร่าง",
  approved: "อนุมัติแล้ว",
  converted: "ออกบิลแล้ว",
  rejected: "ไม่อนุมัติ",
};

export const PO_STATUS_TH: Record<string, string> = {
  draft: "ร่าง",
  ordered: "สั่งซื้อแล้ว",
  received: "รับเข้าคลังแล้ว",
  cancelled: "ยกเลิก",
};

export const VISIT_STATUS_TH: Record<string, string> = {
  waiting: "รอตรวจ",
  in_progress: "กำลังตรวจ",
  ready_for_payment: "รอชำระ",
  billed: "ชำระแล้ว",
  cancelled: "ยกเลิก",
};

export const MEMBER_TIER_TH: Record<string, string> = {
  standard: "ทั่วไป",
  silver: "ซิลเวอร์",
  vip: "VIP",
};

export const GENDER_SYMBOL: Record<string, string> = {
  male: "♂",
  female: "♀",
  unknown: "-",
};
