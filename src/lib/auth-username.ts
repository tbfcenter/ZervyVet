export const INTERNAL_USERNAME_DOMAIN = "clinic.local";

/**
 * แปลงชื่อผู้ใช้งาน (Username) เป็นรูปแบบอีเมลภายในสำหรับ Supabase Auth
 * หากผู้ใช้กรอกอีเมลที่มี @ อยู่แล้ว จะใช้ค่าเดิมโดยตรง
 */
export function usernameToAuthEmail(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "";
  if (cleaned.includes("@")) return cleaned;
  return `${cleaned}@${INTERNAL_USERNAME_DOMAIN}`;
}

/**
 * แสดงชื่อผู้ใช้งานแบบสะอาดตา (ตัด @clinic.local ออก)
 */
export function formatDisplayUsername(email?: string | null): string {
  if (!email) return "";
  const suffix = `@${INTERNAL_USERNAME_DOMAIN}`;
  if (email.toLowerCase().endsWith(suffix)) {
    return email.slice(0, -suffix.length);
  }
  return email;
}
