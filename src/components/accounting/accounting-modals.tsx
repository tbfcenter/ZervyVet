"use client";

import { X } from "lucide-react";
import { formatCurrencyTHB } from "@/lib/utils";
import { calcVat7, calcWhtAmount } from "@/lib/accounting-calc";
import type {
  Invoice,
  Owner,
  PurchaseTaxRecord,
  WhtCertificate,
  WhtFormType,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface InvoiceWithOwner extends Invoice {
  owners?: Pick<Owner, "full_name" | "phone" | "address" | "tax_id"> | null;
}

export interface AccountingModalsProps {
  cnModalInv: InvoiceWithOwner | null;
  cnReason: string;
  savingCn: boolean;
  onCnReasonChange: (v: string) => void;
  onCloseCn: () => void;
  onSubmitCn: (e: React.FormEvent) => void;

  editingPt: PurchaseTaxRecord | null;
  editPtDate: string;
  editPtInvNo: string;
  editPtVendor: string;
  editPtVendorTaxId: string;
  editPtDesc: string;
  editPtBeforeVat: string;
  savingEditPt: boolean;
  onEditPtDateChange: (v: string) => void;
  onEditPtInvNoChange: (v: string) => void;
  onEditPtVendorChange: (v: string) => void;
  onEditPtVendorTaxIdChange: (v: string) => void;
  onEditPtDescChange: (v: string) => void;
  onEditPtBeforeVatChange: (v: string) => void;
  onCloseEditPt: () => void;
  onSubmitEditPt: (e: React.FormEvent) => void;

  editingWht: WhtCertificate | null;
  editWhtDate: string;
  editWhtFormType: WhtFormType;
  editWhtPayee: string;
  editWhtTaxId: string;
  editWhtAddr: string;
  editWhtIncome: string;
  editWhtGross: string;
  editWhtRate: string;
  savingEditWht: boolean;
  onEditWhtDateChange: (v: string) => void;
  onEditWhtFormTypeChange: (v: WhtFormType) => void;
  onEditWhtPayeeChange: (v: string) => void;
  onEditWhtTaxIdChange: (v: string) => void;
  onEditWhtAddrChange: (v: string) => void;
  onEditWhtIncomeChange: (v: string) => void;
  onEditWhtGrossChange: (v: string) => void;
  onEditWhtRateChange: (v: string) => void;
  onCloseEditWht: () => void;
  onSubmitEditWht: (e: React.FormEvent) => void;

  deleteTarget: {
    kind: "purchase_tax" | "wht";
    id: string;
    label: string;
  } | null;
  deleting: boolean;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;
}

export function AccountingModals(props: AccountingModalsProps) {
  const {
    cnModalInv,
    cnReason,
    savingCn,
    onCnReasonChange,
    onCloseCn,
    onSubmitCn,
    editingPt,
    editPtDate,
    editPtInvNo,
    editPtVendor,
    editPtVendorTaxId,
    editPtDesc,
    editPtBeforeVat,
    savingEditPt,
    onEditPtDateChange,
    onEditPtInvNoChange,
    onEditPtVendorChange,
    onEditPtVendorTaxIdChange,
    onEditPtDescChange,
    onEditPtBeforeVatChange,
    onCloseEditPt,
    onSubmitEditPt,
    editingWht,
    editWhtDate,
    editWhtFormType,
    editWhtPayee,
    editWhtTaxId,
    editWhtAddr,
    editWhtIncome,
    editWhtGross,
    editWhtRate,
    savingEditWht,
    onEditWhtDateChange,
    onEditWhtFormTypeChange,
    onEditWhtPayeeChange,
    onEditWhtTaxIdChange,
    onEditWhtAddrChange,
    onEditWhtIncomeChange,
    onEditWhtGrossChange,
    onEditWhtRateChange,
    onCloseEditWht,
    onSubmitEditWht,
    deleteTarget,
    deleting,
    onCloseDelete,
    onConfirmDelete,
  } = props;

  return (
    <>
      {/* Modal: Issue Credit Note */}
      {cnModalInv && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card w-full max-w-md rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h4 className="text-base font-bold text-[#042130]">
                ออกใบลดหนี้ (CN) · อ้างอิง {cnModalInv.invoice_no}
              </h4>
              <button
                type="button"
                onClick={onCloseCn}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={onSubmitCn} className="mt-4 space-y-4">
              <p className="text-xs text-[#535862]">
                ยอดใบลดหนี้:{" "}
                <strong>{formatCurrencyTHB(Number(cnModalInv.grand_total))}</strong>{" "}
                (รวม VAT {formatCurrencyTHB(Number(cnModalInv.vat_amount))})
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  สาเหตุการออกใบลดหนี้ *
                </label>
                <Input
                  required
                  value={cnReason}
                  onChange={(e) => onCnReasonChange(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCloseCn}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingCn}>
                  {savingCn ? "กำลังบันทึก..." : "ยืนยันออกใบลดหนี้"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Purchase Tax Record */}
      {editingPt && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขรายการภาษีซื้อ"
        >
          <div className="sf-card w-full max-w-lg rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h4 className="text-base font-bold text-[#042130]">
                แก้ไขใบกำกับภาษีซื้อ
              </h4>
              <button
                type="button"
                onClick={onCloseEditPt}
                aria-label="ปิด"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={onSubmitEditPt} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    วันที่ใบกำกับ *
                  </label>
                  <Input
                    required
                    type="date"
                    value={editPtDate}
                    onChange={(e) => onEditPtDateChange(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    เลขที่ใบกำกับ *
                  </label>
                  <Input
                    required
                    value={editPtInvNo}
                    onChange={(e) => onEditPtInvNoChange(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ผู้ขาย / ซัพพลายเออร์ *
                  </label>
                  <Input
                    required
                    value={editPtVendor}
                    onChange={(e) => onEditPtVendorChange(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    Tax ID 13 หลัก
                  </label>
                  <Input
                    value={editPtVendorTaxId}
                    onChange={(e) => onEditPtVendorTaxIdChange(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ยอดก่อน VAT (บาท) *
                  </label>
                  <Input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={editPtBeforeVat}
                    onChange={(e) => onEditPtBeforeVatChange(e.target.value)}
                  />
                </div>
                <div className="flex flex-col justify-end rounded-lg bg-[#F6F9FA] px-3 py-2 text-xs">
                  <span className="text-[#666666]">VAT 7% คำนวณใหม่</span>
                  <span className="font-bold text-[#0F766E]">
                    {formatCurrencyTHB(calcVat7(Number(editPtBeforeVat) || 0).vat)}
                  </span>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">รายละเอียด</label>
                <Input
                  value={editPtDesc}
                  onChange={(e) => onEditPtDescChange(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={onCloseEditPt}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingEditPt}>
                  {savingEditPt ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit WHT 50 ทวิ */}
      {editingWht && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขหนังสือรับรอง 50 ทวิ"
        >
          <div className="sf-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h4 className="text-base font-bold text-[#042130]">
                แก้ไข 50 ทวิ · {editingWht.cert_no}
              </h4>
              <button
                type="button"
                onClick={onCloseEditWht}
                aria-label="ปิด"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={onSubmitEditWht} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    วันที่จ่ายเงิน *
                  </label>
                  <Input
                    required
                    type="date"
                    value={editWhtDate}
                    onChange={(e) => onEditWhtDateChange(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">แบบยื่น</label>
                  <select
                    value={editWhtFormType}
                    onChange={(e) =>
                      onEditWhtFormTypeChange(e.target.value as WhtFormType)
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                  >
                    <option value="pnd3">ภ.ง.ด.3 (บุคคลธรรมดา)</option>
                    <option value="pnd53">ภ.ง.ด.53 (นิติบุคคล)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ชื่อผู้รับเงิน *
                  </label>
                  <Input
                    required
                    value={editWhtPayee}
                    onChange={(e) => onEditWhtPayeeChange(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    เลขบัตร / Tax ID *
                  </label>
                  <Input
                    required
                    value={editWhtTaxId}
                    onChange={(e) => onEditWhtTaxIdChange(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  ประเภทเงินได้ *
                </label>
                <Input
                  required
                  value={editWhtIncome}
                  onChange={(e) => onEditWhtIncomeChange(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  ที่อยู่ผู้รับเงิน
                </label>
                <Input
                  value={editWhtAddr}
                  onChange={(e) => onEditWhtAddrChange(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    ยอดจ่าย (บาท) *
                  </label>
                  <Input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={editWhtGross}
                    onChange={(e) => onEditWhtGrossChange(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    อัตราหัก (%)
                  </label>
                  <select
                    value={editWhtRate}
                    onChange={(e) => onEditWhtRateChange(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-2 text-sm"
                  >
                    <option value="1">1%</option>
                    <option value="2">2%</option>
                    <option value="3">3%</option>
                    <option value="5">5%</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end rounded-lg bg-[#F6F9FA] px-3 py-2 text-xs">
                  <span className="text-[#666666]">ยอดหักใหม่</span>
                  <span className="font-bold text-[#0F766E]">
                    {formatCurrencyTHB(
                      calcWhtAmount(
                        Number(editWhtGross) || 0,
                        Number(editWhtRate) || 0
                      )
                    )}
                  </span>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={onCloseEditWht}>
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={savingEditWht}>
                  {savingEditWht ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Delete Confirmation */}
      {deleteTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการลบรายการภาษี"
        >
          <div className="sf-card w-full max-w-sm rounded-2xl bg-white p-6">
            <h4 className="text-base font-bold text-red-700">ยืนยันการลบรายการ</h4>
            <p className="mt-2 text-xs text-[#535862]">
              ต้องการลบ <strong>{deleteTarget.label}</strong> ออกจากระบบใช่หรือไม่?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onCloseDelete}
                disabled={deleting}
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                variant="navy"
                onClick={onConfirmDelete}
                disabled={deleting}
              >
                {deleting ? "กำลังลบ..." : "ยืนยันลบ"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
