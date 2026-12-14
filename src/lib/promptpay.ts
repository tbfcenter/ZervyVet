/**
 * EMVCo Standard PromptPay QR Payload Generator (Bank of Thailand)
 * Supports 10-digit Thai mobile numbers and 13-digit National/Tax IDs.
 */

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function generatePromptPayPayload(targetRaw: string, amount?: number): string {
  const digits = targetRaw.replace(/\D/g, "");
  if (!digits) return "";

  let accountTag = "01";
  let formattedTarget = digits;

  if (digits.length === 10 && digits.startsWith("0")) {
    accountTag = "01";
    formattedTarget = `0066${digits.slice(1)}`;
  } else if (digits.length === 13) {
    accountTag = "02";
    formattedTarget = digits;
  } else if (digits.length >= 15) {
    accountTag = "03";
    formattedTarget = digits.slice(0, 15);
  }

  const merchantAccountInfo = tlv(
    "29",
    tlv("00", "A000000677010111") + tlv(accountTag, formattedTarget)
  );

  const hasAmount = typeof amount === "number" && amount > 0;
  const parts = [
    tlv("00", "01"), // Payload Format Indicator
    tlv("01", hasAmount ? "12" : "11"), // 12 = Dynamic (with amount), 11 = Static
    merchantAccountInfo,
    tlv("53", "764"), // Currency THB
    ...(hasAmount ? [tlv("54", amount.toFixed(2))] : []),
    tlv("58", "TH"), // Country Code
  ];

  const body = `${parts.join("")}6304`;
  return `${body}${crc16Ccitt(body)}`;
}
