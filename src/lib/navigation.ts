import type { StaffRole } from "@/types/database";

export type NavGroup = "หน้างานหลัก" | "หอผู้ป่วยและบริการ" | "คลังและบริหาร";

export interface NavItem {
  href: string;
  label: string;
  group: NavGroup;
  roles: StaffRole[];
  badgeKey?: "opd" | "billing" | "appointments" | "grooming" | "ipd" | "lowStock";
  badgeTone?: "brand" | "subtle" | "danger";
}

export const NAV_ITEMS: NavItem[] = [
  // 1. หน้างานหลัก (5 เมนูใช้งานทุกวัน อยู่ด้านบนสุดเสมอ)
  {
    href: "/",
    label: "ภาพรวม",
    group: "หน้างานหลัก",
    roles: ["admin", "vet", "reception", "groomer"],
  },
  {
    href: "/records",
    label: "เวชระเบียน",
    group: "หน้างานหลัก",
    roles: ["admin", "vet", "reception"],
  },
  {
    href: "/opd",
    label: "ห้องตรวจ OPD",
    group: "หน้างานหลัก",
    roles: ["admin", "vet"],
    badgeKey: "opd",
    badgeTone: "brand",
  },
  {
    href: "/appointments",
    label: "นัดหมาย",
    group: "หน้างานหลัก",
    roles: ["admin", "vet", "reception", "groomer"],
    badgeKey: "appointments",
    badgeTone: "subtle",
  },
  {
    href: "/billing",
    label: "การเงิน",
    group: "หน้างานหลัก",
    roles: ["admin", "reception"],
    badgeKey: "billing",
    badgeTone: "brand",
  },

  // 2. หอผู้ป่วยและบริการ (พับย่อกลุ่มได้)
  {
    href: "/ipd",
    label: "สัตว์ป่วยใน IPD",
    group: "หอผู้ป่วยและบริการ",
    roles: ["admin", "vet"],
    badgeKey: "ipd",
    badgeTone: "subtle",
  },
  {
    href: "/lab",
    label: "แล็บและเอกซเรย์",
    group: "หอผู้ป่วยและบริการ",
    roles: ["admin", "vet"],
  },
  {
    href: "/grooming",
    label: "อาบน้ำ-ตัดขน",
    group: "หอผู้ป่วยและบริการ",
    roles: ["admin", "reception", "groomer"],
    badgeKey: "grooming",
    badgeTone: "subtle",
  },
  {
    href: "/boarding",
    label: "ฝากเลี้ยง",
    group: "หอผู้ป่วยและบริการ",
    roles: ["admin", "reception", "groomer"],
  },

  // 3. คลังและบริหาร (พับย่อกลุ่มได้)
  {
    href: "/inventory",
    label: "คลังเวชภัณฑ์",
    group: "คลังและบริหาร",
    roles: ["admin", "vet", "reception"],
    badgeKey: "lowStock",
    badgeTone: "danger",
  },
  {
    href: "/accounting",
    label: "บัญชีและภาษี",
    group: "คลังและบริหาร",
    roles: ["admin", "reception"],
  },
  {
    href: "/reports",
    label: "รายงาน",
    group: "คลังและบริหาร",
    roles: ["admin", "vet"],
  },
  {
    href: "/settings",
    label: "ตั้งค่าคลินิก",
    group: "คลังและบริหาร",
    roles: ["admin"],
  },
];

export const NAV_GROUPS: NavGroup[] = [
  "หน้างานหลัก",
  "หอผู้ป่วยและบริการ",
  "คลังและบริหาร",
];
