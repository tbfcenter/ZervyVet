export interface ParsedSoapResult {
  chief_complaint?: string;
  subjective?: string;
  objective?: string;
  assessment?: string;
  plan?: string;
  diagnosis?: string;
  temp_c?: string;
  weight_kg?: string;
}

/**
 * แยกข้อความจากการพูดภาษาไทยของสัตวแพทย์เข้าสู่ช่อง SOAP, Vitals และ Diagnosis
 */
export function parseThaiVoiceToSoap(transcript: string): ParsedSoapResult {
  const text = transcript.trim();
  if (!text) return {};

  const result: ParsedSoapResult = {};

  // Extract vitals if spoken
  const tempMatch = text.match(/(?:อุณหภูมิ|ไข้|temp)\s*([34]\d(?:\.\d)?)/i);
  if (tempMatch) result.temp_c = tempMatch[1];

  const weightMatch = text.match(/(?:น้ำหนัก|หนัก)\s*(\d+(?:\.\d+)?)\s*(?:กิโล|กก|kg)/i);
  if (weightMatch) result.weight_kg = weightMatch[1];

  // Segment by clinical cues
  const sentences = text
    .split(/(?:\n|(?<=ครับ)|(?<=ค่ะ)|(?<=,)|\s{2,})/)
    .map((s) => s.trim())
    .filter(Boolean);

  const sList: string[] = [];
  const oList: string[] = [];
  const aList: string[] = [];
  const pList: string[] = [];

  for (const part of sentences) {
    if (/(?:แผนการรักษา|รักษาโดย|จ่ายยา|ฉีดยา|นัด|งดอาบน้ำ|plan|แอดมิด|admit)/i.test(part)) {
      pList.push(part);
    } else if (/(?:วินิจฉัย|สงสัย|น่าจะเป็น|ประเมิน|diagnosis|assessment|ภาวะ|โรค)/i.test(part)) {
      aList.push(part);
    } else if (/(?:ตรวจร่างกาย|เยื่อเมือก|ฟังปอด|หัวใจ|ต่อมน้ำเหลือง|อุณหภูมิ|ผิวหนัง|แผล|objective)/i.test(part)) {
      oList.push(part);
    } else {
      sList.push(part);
    }
  }

  if (sList.length > 0) {
    result.chief_complaint = sList[0].slice(0, 120);
    result.subjective = sList.join(" ");
  } else {
    result.subjective = text;
  }

  if (oList.length > 0) result.objective = oList.join(" ");
  if (aList.length > 0) {
    result.assessment = aList.join(" ");
    result.diagnosis = aList[0]
      .replace(/^(?:วินิจฉัย(?:ว่า)?|สงสัย(?:ว่า)?|น่าจะเป็น|ประเมิน(?:ว่า)?)\s*/i, "")
      .trim();
  }
  if (pList.length > 0) result.plan = pList.join(" ");

  return result;
}
