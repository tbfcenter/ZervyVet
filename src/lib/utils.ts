import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrencyTHB(amount: number): string {
  return new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatThaiDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

/**
 * คืนค่าวันที่ปัจจุบันในเขตเวลาประเทศไทย (Asia/Bangkok, UTC+7) รูปแบบ YYYY-MM-DD
 * ป้องกันบั๊กวันที่ย้อนหลัง 1 วันช่วงเวลา 00:00 - 06:59 น.
 */
export function getBangkokTodayIso(baseDate: Date = new Date()): string {
  const bkkMs = baseDate.getTime() + 7 * 60 * 60 * 1000;
  return new Date(bkkMs).toISOString().slice(0, 10);
}

/**
 * คืนค่าเวลาเริ่มต้นของวันนี้ตามเวลาประเทศไทยในรูปแบบ ISO พร้อม Offset (+07:00)
 */
export function getBangkokStartOfDayIso(baseDate: Date = new Date()): string {
  return `${getBangkokTodayIso(baseDate)}T00:00:00+07:00`;
}
