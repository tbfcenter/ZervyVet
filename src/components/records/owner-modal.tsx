"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { MemberTier, Owner } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface OwnerFormValues {
  full_name: string;
  phone: string;
  line_id: string;
  tax_id: string;
  address: string;
  member_tier: MemberTier;
  discount_percent: number;
  deposit_balance: number;
}

const TIER_DEFAULT_DISCOUNT: Record<MemberTier, number> = {
  standard: 0,
  silver: 5,
  vip: 10,
};

interface OwnerModalProps {
  open: boolean;
  owner: Owner | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (values: OwnerFormValues) => Promise<void>;
}

export function OwnerModal({
  open,
  owner,
  saving,
  onClose,
  onSubmit,
}: OwnerModalProps) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [lineId, setLineId] = useState("");
  const [taxId, setTaxId] = useState("");
  const [address, setAddress] = useState("");
  const [memberTier, setMemberTier] = useState<MemberTier>("standard");
  const [discountPercent, setDiscountPercent] = useState(0);
  const [depositBalance, setDepositBalance] = useState(0);

  useEffect(() => {
    if (!open) return;
    if (owner) {
      setFullName(owner.full_name);
      setPhone(owner.phone);
      setLineId(owner.line_id ?? "");
      setTaxId(owner.tax_id ?? "");
      setAddress(owner.address ?? "");
      setMemberTier(owner.member_tier);
      setDiscountPercent(Number(owner.discount_percent ?? 0));
      setDepositBalance(Number(owner.deposit_balance ?? 0));
    } else {
      setFullName("");
      setPhone("");
      setLineId("");
      setTaxId("");
      setAddress("");
      setMemberTier("standard");
      setDiscountPercent(0);
      setDepositBalance(0);
    }
  }, [open, owner]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    await onSubmit({
      full_name: fullName.trim(),
      phone: phone.trim(),
      line_id: lineId.trim(),
      tax_id: taxId.trim(),
      address: address.trim(),
      member_tier: memberTier,
      discount_percent: Number(discountPercent) || 0,
      deposit_balance: Number(depositBalance) || 0,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={owner ? "แก้ไขข้อมูลเจ้าของ" : "เพิ่มเจ้าของใหม่"}
    >
      <div className="sf-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
          <h2 className="text-base font-bold text-[#042130]">
            {owner ? `แก้ไขเจ้าของ (${owner.member_code})` : "เพิ่มเจ้าของใหม่"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#042130]">
              ชื่อ-นามสกุล *
            </label>
            <Input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="เช่น สมชาย ใจดี"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                เบอร์โทรศัพท์ *
              </label>
              <Input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08x-xxx-xxxx"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                Line ID
              </label>
              <Input
                value={lineId}
                onChange={(e) => setLineId(e.target.value)}
                placeholder="@lineid"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                ระดับสมาชิก
              </label>
              <select
                value={memberTier}
                onChange={(e) => {
                  const next = e.target.value as MemberTier;
                  setMemberTier(next);
                  setDiscountPercent(TIER_DEFAULT_DISCOUNT[next]);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
              >
                <option value="standard">Standard</option>
                <option value="silver">Silver</option>
                <option value="vip">VIP</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                ส่วนลด (%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value))}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                เงินมัดจำ (บาท)
              </label>
              <Input
                type="number"
                min={0}
                step="1"
                value={depositBalance}
                onChange={(e) => setDepositBalance(Number(e.target.value))}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#042130]">
              เลขประจำตัวผู้เสียภาษี 13 หลัก (สำหรับใบกำกับภาษี)
            </label>
            <Input
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="เว้นว่างได้หากไม่ขอใบกำกับภาษีเต็มรูป"
              maxLength={17}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#042130]">
              ที่อยู่
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="ที่อยู่สำหรับออกใบเสร็จ"
              className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3.5 py-2 text-sm text-[#101314] placeholder:text-[#666666] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E5E5] pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
