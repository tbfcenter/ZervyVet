const THAI_DIGITS = ["ศูนย์", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const THAI_POSITIONS = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน", "ล้าน"];

function readSixDigitGroup(group: string): string {
  let result = "";
  const len = group.length;
  let hasHigherNonZero = false;

  for (let i = 0; i < len; i++) {
    const digit = Number(group[i]);
    const pos = len - i - 1;
    if (digit === 0) continue;

    if (pos === 1 && digit === 1) {
      result += "สิบ";
    } else if (pos === 1 && digit === 2) {
      result += "ยี่สิบ";
    } else if (pos === 0 && digit === 1 && hasHigherNonZero) {
      result += "เอ็ด";
    } else {
      result += THAI_DIGITS[digit] + THAI_POSITIONS[pos];
    }
    hasHigherNonZero = true;
  }
  return result;
}

function readIntPart(numStr: string): string {
  const cleaned = numStr.replace(/^0+/, "");
  if (!cleaned) return "ศูนย์";

  const groups: string[] = [];
  for (let end = cleaned.length; end > 0; end -= 6) {
    groups.unshift(cleaned.slice(Math.max(0, end - 6), end));
  }

  let result = "";
  for (let g = 0; g < groups.length; g++) {
    const part = readSixDigitGroup(groups[g]);
    const isLast = g === groups.length - 1;
    if (part) {
      result += part;
    }
    if (!isLast) {
      result += "ล้าน";
    }
  }
  return result || "ศูนย์";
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
