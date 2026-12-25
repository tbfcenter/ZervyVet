export interface QuickSoapTemplate {
  label: string;
  chief_complaint: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  diagnosis: string;
}

export const QUICK_SOAP_TEMPLATES: QuickSoapTemplate[] = [
  {
    label: "ตรวจสุขภาพ / วัคซีน",
    chief_complaint: "มาตรวจสุขภาพประจำปีและฉีดวัคซีน",
    subjective: "ร่าเริง กินอาหารและน้ำปกติ ขับถ่ายปกติ ไม่มีอาเจียนหรือท้องเสีย",
    objective: "BAR, pink MM, CRT <2s, ปอดและหัวใจปกติ, คลำช่องท้องไม่พบก้อนผิดปกติ",
    assessment: "สุขภาพแข็งแรง พร้อมรับวัคซีน",
    plan: "ฉีดวัคซีนตามโปรแกรม + ถ่ายพยาธิ/ป้องกันเห็บหมัด นัดกระตุ้นตามกำหนด",
    diagnosis: "Healthy / Routine Vaccination",
  },
  {
    label: "ท้องเสีย / อาเจียน",
    chief_complaint: "อาเจียน ถ่ายเหลว ซึม เบื่ออาหาร",
    subjective: "เริ่มมีอาการอาเจียนและถ่ายเหลว 1-2 วัน กินอาหารน้อยลง",
    objective: "ซึมเล็กน้อย, mild dehydration 5%, ช่องท้องตึงเล็กน้อย, เสียงลำไส้เพิ่ม",
    assessment: "Acute Gastroenteritis (ทางเดินอาหารอักเสบเฉียบพลัน)",
    plan: "ให้ยาลดอาเจียน ยาเคลือบกระเพาะ ยาฆ่าเชื้อ/โปรไบโอติก และปรับอาหารย่อยง่าย",
    diagnosis: "Acute Gastroenteritis",
  },
  {
    label: "ผิวหนัง / เห็บหมัด",
    chief_complaint: "คัน เกาบ่อย ขนร่วง ผิวหนังแดงเป็นผื่น",
    subjective: "เจ้าของสังเกตเห็นคันและเลียตัวบ่อย พบรอยแดง/สะเก็ดผิวหนัง",
    objective: "พบรอยแดง (erythema), สะเก็ดรังแค, ขนร่วงบางส่วน ตรวจหาปรสิตภายนอก",
    assessment: "Dermatitis / Allergic or Parasitic Skin Disease",
    plan: "ให้ยาลดคัน/ลดอักเสบ แชมพูยา และยาป้องกันเห็บหมัดไรขี้เรื้อน",
    diagnosis: "Dermatitis",
  },
  {
    label: "หวัด / ทางเดินหายใจ",
    chief_complaint: "จาม มีน้ำมูก ไอ หายใจมีเสียง",
    subjective: "มีน้ำมูกใส-ขุ่น จามบ่อย 2-3 วัน เริ่มกินน้อยลง",
    objective: "มีน้ำมูกที่จมูก, ตาแฉะเล็กน้อย, ฟังปอดปกติ/มีเสียง upper airway",
    assessment: "Upper Respiratory Tract Infection (URTI)",
    plan: "ให้ยาปฏิชีวนะ ยาลดน้ำมูก/ละลายเสมหะ และพ่นยาหากจำเป็น นัดติดตามอาการ 5-7 วัน",
    diagnosis: "Upper Respiratory Tract Infection",
  },
  {
    label: "ทำแผล / ผ่าตัดเล็ก",
    chief_complaint: "มีบาดแผล ต้องการล้างแผล/ตรวจแผล",
    subjective: "เจ้าของพามาล้างแผลและติดตามอาการ",
    objective: "ตรวจบาดแผล ขอบแผลเรียบร้อย ไม่มีหนอง/บวมแดงผิดปกติ",
    assessment: "Wound Care / Post-op Follow-up",
    plan: "ทำความสะอาดแผล ใส่ยา ใส่คอลลาร์กันเลีย และให้ยาฆ่าเชื้อ/ลดปวดกลับบ้าน",
    diagnosis: "Wound Care",
  },
];
