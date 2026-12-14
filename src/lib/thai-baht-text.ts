const THAI_DIGITS = ["ศูนย์", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const THAI_POSITIONS = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน", "ล้าน"];

function readIntPart(numStr: string): string {
  if (!numStr || /^0+$/.test(numStr)) return "ศูนย์";
  let result = "";
  const len = numStr.length;

  for (let i = 0; i < len; i++) {
    const digit = Number(numStr[i]);
    const pos = (len - i - 1) % 6;
    const isMillionBoundary = (len - i - 1) > 0 && pos === 0;

    if (digit !== 0) {
      if (pos === 1 && digit === 1) {
        result += "สิบ";
      } else if (pos === 1 && digit === 2) {
        result += "ยี่สิบ";
      } else if (pos === 0 && digit === 1 && len > 1 && numStr[i - 1] !== "0") {
        result += "เอ็ด";
      } else {
        result += THAI_DIGITS[digit] + THAI_POSITIONS[pos];
      }
    }

    if (isMillionBoundary) {
      result += "ล้าน";
    }
  }
  return result;
}

/**
 * แปลงตัวเลขเป็นข้อความจำนวนเงินภาษาไทยมาตรฐานกรมสรรพากร
 * เช่น 585 -> "ห้าร้อยแปดสิบห้าบาทถ้วน"
 */
export function numberToThaiBahtText(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  const [intPart, decPart] = safe.toFixed(2).split(".");
  const bahtText = `${readIntPart(intPart)}บาท`;

  if (decPart === "00") {
    return `${bahtText}ถ้วน`;
  }
  return `${bahtText}${readIntPart(decPart)}สตางค์`;
}
