"use client";

import { numberToThaiBahtText } from "@/lib/thai-baht-text";
import { PAYMENT_METHOD_TH, PAYMENT_STATUS_TH } from "@/lib/labels";
import { formatCurrencyTHB, formatThaiDate } from "@/lib/utils";
import type {
  ClinicSettings,
  Invoice,
  Owner,
  PurchaseTaxRecord,
  TaxCreditNote,
  VisitItem,
  WhtCertificate,
} from "@/types/database";

export interface PrintableInvoice extends Invoice {
  owners?: Pick<Owner, "full_name" | "phone" | "address"> | null;
}

export function FullTaxInvoiceSheet({
  invoice,
  items,
  settings,
  copyLabel,
  customerTaxId,
  customerBranch = "สำนักงานใหญ่",
}: {
  invoice: PrintableInvoice;
  items: VisitItem[];
  settings: ClinicSettings;
  copyLabel: string;
  customerTaxId: string;
  customerBranch?: string;
}) {
  const total = Number(invoice.grand_total ?? 0);
  const vat = Number(invoice.vat_amount ?? 0);
  const beforeVat = Number((total - vat).toFixed(2));
  const totalDiscount =
    Number(invoice.member_discount ?? 0) + Number(invoice.extra_discount ?? 0);

  return (
    <div className="print-page-break mx-auto w-full max-w-[186mm] bg-white text-[11px] leading-relaxed text-black">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
        <div className="flex items-start gap-3">
          {settings.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={settings.logo_url}
              alt={settings.clinic_name}
              className="max-h-14 max-w-[110px] shrink-0 object-contain"
            />
          )}
          <div className="space-y-0.5">
            <h1 className="text-base font-bold">{settings.clinic_name}</h1>
            <p>{settings.address || "-"}</p>
            <p>
              เลขประจำตัวผู้เสียภาษีอากร: <strong>{settings.tax_id || "-"}</strong>{" "}
              (สำนักงานใหญ่)
            </p>
            <p>โทรศัพท์: {settings.phone || "-"}</p>
          </div>
        </div>
        <div className="shrink-0 rounded border border-black px-3.5 py-2 text-right">
          <p className="text-sm font-bold">ใบกำกับภาษี / ใบเสร็จรับเงิน</p>
          <p className="text-[11px] font-semibold">({copyLabel})</p>
          <p className="mt-1">
            เลขที่: <strong>{invoice.invoice_no}</strong>
          </p>
          <p>วันที่: {formatThaiDate(invoice.issued_at)}</p>
        </div>
      </div>

      {/* Customer Box */}
      <div className="my-3 grid grid-cols-12 gap-2 rounded border border-black p-2.5">
        <div className="col-span-8 space-y-0.5">
          <p>
            <strong>ชื่อลูกค้า:</strong> {invoice.owners?.full_name ?? "ลูกค้าทั่วไป"}
          </p>
          <p>
            <strong>ที่อยู่:</strong> {invoice.owners?.address || "-"}
          </p>
          <p>
            <strong>เลขประจำตัวผู้เสียภาษี:</strong> {customerTaxId || "-"}{" "}
            ({customerBranch})
          </p>
        </div>
        <div className="col-span-4 space-y-0.5 text-right">
          <p>
            <strong>วิธีชำระเงิน:</strong>{" "}
            {PAYMENT_METHOD_TH[invoice.payment_method] ?? invoice.payment_method}
          </p>
          <p>
            <strong>สถานะ:</strong>{" "}
            {PAYMENT_STATUS_TH[invoice.payment_status] ?? invoice.payment_status}
          </p>
          <p>
            <strong>โทรศัพท์:</strong> {invoice.owners?.phone || "-"}
          </p>
        </div>
      </div>

      {/* Official Line-Item Table */}
      <table className="w-full border-collapse border border-black text-[11px]">
        <thead>
          <tr className="bg-gray-100">
            <th className="w-10 border border-black p-1.5 text-center">ลำดับ</th>
            <th className="border border-black p-1.5 text-left">รายการสินค้า / บริการ</th>
            <th className="w-16 border border-black p-1.5 text-right">จำนวน</th>
            <th className="w-16 border border-black p-1.5 text-center">หน่วย</th>
            <th className="w-24 border border-black p-1.5 text-right">ราคา/หน่วย</th>
            <th className="w-28 border border-black p-1.5 text-right">จำนวนเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody>
          {items.length > 0 ? (
            items.map((it, idx) => (
              <tr key={it.id}>
                <td className="border border-black p-1.5 text-center">{idx + 1}</td>
                <td className="border border-black p-1.5">{it.item_name}</td>
                <td className="border border-black p-1.5 text-right">{it.quantity}</td>
                <td className="border border-black p-1.5 text-center">{it.unit}</td>
                <td className="border border-black p-1.5 text-right">
                  {Number(it.unit_price).toLocaleString("th-TH", {
                    minimumFractionDigits: 2,
                  })}
                </td>
                <td className="border border-black p-1.5 text-right">
                  {Number(it.total_price).toLocaleString("th-TH", {
                    minimumFractionDigits: 2,
                  })}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td className="border border-black p-2 text-center">1</td>
              <td className="border border-black p-2">
                ค่ารักษาพยาบาลสัตว์ ยา และเวชภัณฑ์ (ตามเลขที่ใบเสร็จ {invoice.invoice_no})
              </td>
              <td className="border border-black p-2 text-right">1</td>
              <td className="border border-black p-2 text-center">ครั้ง</td>
              <td className="border border-black p-2 text-right">
                {Number(invoice.subtotal).toLocaleString("th-TH", {
                  minimumFractionDigits: 2,
                })}
              </td>
              <td className="border border-black p-2 text-right">
                {Number(invoice.subtotal).toLocaleString("th-TH", {
                  minimumFractionDigits: 2,
                })}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Summary + Thai Baht Text */}
      <div className="mt-0 grid grid-cols-12 border-x border-b border-black">
        <div className="col-span-7 flex flex-col justify-between border-r border-black p-2.5">
          <div>
            <p className="text-[10px] text-gray-600">จำนวนเงินตัวอักษร</p>
            <p className="mt-1 text-xs font-bold">
              ({numberToThaiBahtText(total)})
            </p>
          </div>
          <div className="mt-2 space-y-0.5 text-[10px] text-gray-700">
            {settings.bank_account_no && (
              <p>
                <strong>ชำระโดยโอนเงินเข้าบัญชี:</strong>{" "}
                {settings.bank_name || "ธนาคาร"} เลขที่{" "}
                <strong>{settings.bank_account_no}</strong>{" "}
                {settings.bank_account_name ? `(${settings.bank_account_name})` : ""}
              </p>
            )}
            <p className="text-gray-600">
              เอกสารนี้จัดทำขึ้นตามประมวลรัษฎากร · กรุณาตรวจสอบรายการก่อนออกจากคลินิก
            </p>
          </div>
        </div>

        <div className="col-span-5 space-y-1 p-2.5 text-right">
          <div className="flex justify-between">
            <span>รวมเป็นเงิน</span>
            <span>{formatCurrencyTHB(Number(invoice.subtotal))}</span>
          </div>
          {totalDiscount > 0 && (
            <div className="flex justify-between">
              <span>หัก ส่วนลด</span>
              <span>-{formatCurrencyTHB(totalDiscount)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>มูลค่าก่อนภาษีมูลค่าเพิ่ม</span>
            <span>{formatCurrencyTHB(beforeVat)}</span>
          </div>
          <div className="flex justify-between">
            <span>ภาษีมูลค่าเพิ่ม 7%</span>
            <span>{formatCurrencyTHB(vat)}</span>
          </div>
          <div className="flex justify-between border-t border-black pt-1 text-xs font-bold">
            <span>จำนวนเงินรวมทั้งสิ้น</span>
            <span>{formatCurrencyTHB(total)}</span>
          </div>
        </div>
      </div>

      {/* Signatures */}
      <div className="mt-10 grid grid-cols-2 gap-12 px-6 text-center">
        <div>
          <div className="border-b border-black pb-10" />
          <p className="mt-1 font-semibold">ผู้รับบริการ / ผู้จ่ายเงิน</p>
          <p className="text-[10px]">วันที่ ......... / ......... / .........</p>
        </div>
        <div>
          <div className="border-b border-black pb-10" />
          <p className="mt-1 font-semibold">
            {invoice.issued_by || "ผู้รับเงิน / ผู้ออกใบกำกับภาษี"}
          </p>
          <p className="text-[10px]">วันที่ {formatThaiDate(invoice.issued_at)}</p>
        </div>
      </div>
    </div>
  );
}

export function OutputVatReportSheet({
  monthStr,
  settings,
  invoices,
}: {
  monthStr: string;
  settings: ClinicSettings;
  invoices: PrintableInvoice[];
}) {
  const active = invoices.filter((i) => i.payment_status === "paid");
  const totalGross = active.reduce((s, i) => s + Number(i.grand_total ?? 0), 0);
  const totalVat = active.reduce((s, i) => s + Number(i.vat_amount ?? 0), 0);
  const totalBefore = Number((totalGross - totalVat).toFixed(2));

  return (
    <div className="mx-auto w-full max-w-[186mm] bg-white text-[11px] text-black">
      <div className="mb-3 text-center">
        {settings.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={settings.logo_url}
            alt={settings.clinic_name}
            className="mx-auto mb-1.5 max-h-12 max-w-[120px] object-contain"
          />
        )}
        <h1 className="text-base font-bold">รายงานภาษีขาย</h1>
        <p>
          เดือนภาษี {monthStr} · ผู้ประกอบการ: {settings.clinic_name} · เลขผู้เสียภาษี{" "}
          {settings.tax_id || "-"} (สำนักงานใหญ่)
        </p>
      </div>
      <table className="w-full border-collapse border border-black text-[10px]">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1.5">ลำดับ</th>
            <th className="border border-black p-1.5">วันที่</th>
            <th className="border border-black p-1.5">เลขที่ใบกำกับภาษี</th>
            <th className="border border-black p-1.5 text-left">ชื่อผู้ซื้อ</th>
            <th className="border border-black p-1.5 text-right">ก่อน VAT</th>
            <th className="border border-black p-1.5 text-right">VAT 7%</th>
            <th className="border border-black p-1.5 text-right">รวมสุทธิ</th>
            <th className="border border-black p-1.5">สถานะ</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((inv, idx) => {
            const total = Number(inv.grand_total ?? 0);
            const vat = Number(inv.vat_amount ?? 0);
            return (
              <tr key={inv.id}>
                <td className="border border-black p-1 text-center">{idx + 1}</td>
                <td className="border border-black p-1 text-center">
                  {formatThaiDate(inv.issued_at)}
                </td>
                <td className="border border-black p-1">{inv.invoice_no}</td>
                <td className="border border-black p-1">
                  {inv.owners?.full_name ?? "ลูกค้าทั่วไป"}
                </td>
                <td className="border border-black p-1 text-right">
                  {Number((total - vat).toFixed(2)).toLocaleString("th-TH", {
                    minimumFractionDigits: 2,
                  })}
                </td>
                <td className="border border-black p-1 text-right">
                  {vat.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                </td>
                <td className="border border-black p-1 text-right">
                  {total.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                </td>
                <td className="border border-black p-1 text-center">
                  {PAYMENT_STATUS_TH[inv.payment_status] ?? inv.payment_status}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-gray-100 font-bold">
            <td colSpan={4} className="border border-black p-1.5 text-right">
              รวมยอดขายปกติ ({active.length} ฉบับ)
            </td>
            <td className="border border-black p-1.5 text-right">
              {totalBefore.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
            </td>
            <td className="border border-black p-1.5 text-right">
              {totalVat.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
            </td>
            <td className="border border-black p-1.5 text-right">
              {totalGross.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
            </td>
            <td className="border border-black p-1.5" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function InputVatReportSheet({
  monthStr,
  settings,
  purchaseTaxes,
}: {
  monthStr: string;
  settings: ClinicSettings;
  purchaseTaxes: PurchaseTaxRecord[];
}) {
  const totalBefore = purchaseTaxes.reduce((s, p) => s + Number(p.before_vat), 0);
  const totalVat = purchaseTaxes.reduce((s, p) => s + Number(p.vat_amount), 0);
  const totalGross = purchaseTaxes.reduce((s, p) => s + Number(p.total_amount), 0);

  return (
    <div className="mx-auto w-full max-w-[186mm] bg-white text-[11px] text-black">
      <div className="mb-3 text-center">
        {settings.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={settings.logo_url}
            alt={settings.clinic_name}
            className="mx-auto mb-1.5 max-h-12 max-w-[120px] object-contain"
          />
        )}
        <h1 className="text-base font-bold">รายงานภาษีซื้อ</h1>
        <p>
          เดือนภาษี {monthStr} · ผู้ประกอบการ: {settings.clinic_name} · เลขผู้เสียภาษี{" "}
          {settings.tax_id || "-"} (สำนักงานใหญ่)
        </p>
      </div>
      <table className="w-full border-collapse border border-black text-[10px]">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1.5">ลำดับ</th>
            <th className="border border-black p-1.5">วันที่</th>
            <th className="border border-black p-1.5">เลขที่ใบกำกับ</th>
            <th className="border border-black p-1.5 text-left">ผู้ขาย / เลขผู้เสียภาษี</th>
            <th className="border border-black p-1.5 text-right">ก่อน VAT</th>
            <th className="border border-black p-1.5 text-right">ภาษีซื้อ 7%</th>
            <th className="border border-black p-1.5 text-right">รวมสุทธิ</th>
          </tr>
        </thead>
        <tbody>
          {purchaseTaxes.map((p, idx) => (
            <tr key={p.id}>
              <td className="border border-black p-1 text-center">{idx + 1}</td>
              <td className="border border-black p-1 text-center">
                {formatThaiDate(p.tax_date)}
              </td>
              <td className="border border-black p-1">{p.tax_invoice_no}</td>
              <td className="border border-black p-1">
                {p.vendor_name} ({p.vendor_tax_id || "-"})
              </td>
              <td className="border border-black p-1 text-right">
                {Number(p.before_vat).toLocaleString("th-TH", {
                  minimumFractionDigits: 2,
                })}
              </td>
              <td className="border border-black p-1 text-right">
                {Number(p.vat_amount).toLocaleString("th-TH", {
                  minimumFractionDigits: 2,
                })}
              </td>
              <td className="border border-black p-1 text-right">
                {Number(p.total_amount).toLocaleString("th-TH", {
                  minimumFractionDigits: 2,
                })}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-gray-100 font-bold">
            <td colSpan={4} className="border border-black p-1.5 text-right">
              รวมภาษีซื้อทั้งหมด ({purchaseTaxes.length} ฉบับ)
            </td>
            <td className="border border-black p-1.5 text-right">
              {totalBefore.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
            </td>
            <td className="border border-black p-1.5 text-right">
              {totalVat.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
            </td>
            <td className="border border-black p-1.5 text-right">
              {totalGross.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function CreditNoteSheet({
  cn,
  settings,
}: {
  cn: TaxCreditNote;
  settings: ClinicSettings;
}) {
  return (
    <div className="mx-auto w-full max-w-[186mm] border border-black bg-white p-6 text-xs text-black">
      {settings.logo_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={settings.logo_url}
          alt={settings.clinic_name}
          className="mx-auto mb-2 max-h-12 max-w-[120px] object-contain"
        />
      )}
      <h1 className="text-center text-base font-bold">
        ใบลดหนี้ / ใบกำกับภาษี
      </h1>
      <p className="text-center">
        {settings.clinic_name} · เลขประจำตัวผู้เสียภาษี {settings.tax_id || "-"} (สำนักงานใหญ่)
      </p>
      <div className="my-4 space-y-1 border-y border-black py-3">
        <p>
          <strong>เลขที่ใบลดหนี้:</strong> {cn.cn_no} · <strong>วันที่:</strong>{" "}
          {formatThaiDate(cn.issued_at)}
        </p>
        <p>
          <strong>อ้างอิงใบกำกับภาษีเดิมเลขที่:</strong> {cn.ref_invoice_no}
        </p>
        <p>
          <strong>ชื่อลูกค้า:</strong> {cn.customer_name} (Tax ID:{" "}
          {cn.customer_tax_id || "-"})
        </p>
        <p>
          <strong>สาเหตุการลดหนี้:</strong> {cn.reason}
        </p>
      </div>
      <div className="space-y-1 text-right">
        <p>มูลค่าที่ลดหนี้ก่อน VAT: {formatCurrencyTHB(Number(cn.before_vat))}</p>
        <p>ภาษีมูลค่าเพิ่ม 7%: {formatCurrencyTHB(Number(cn.vat_amount))}</p>
        <p className="border-t border-black pt-1 text-sm font-bold">
          รวมยอดลดหนี้สุทธิ: {formatCurrencyTHB(Number(cn.total_amount))}
        </p>
        <p className="text-xs font-semibold">
          ({numberToThaiBahtText(Number(cn.total_amount))})
        </p>
      </div>
    </div>
  );
}

export function Wht50TawiSheet({
  wht,
  settings,
}: {
  wht: WhtCertificate;
  settings: ClinicSettings;
}) {
  return (
    <div className="mx-auto w-full max-w-[186mm] border border-black bg-white p-6 text-xs text-black">
      {settings.logo_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={settings.logo_url}
          alt={settings.clinic_name}
          className="mx-auto mb-2 max-h-12 max-w-[120px] object-contain"
        />
      )}
      <h1 className="text-center text-base font-bold">
        หนังสือรับรองการหักภาษี ณ ที่จ่าย (ตามมาตรา 50 ทวิ)
      </h1>
      <p className="text-center">
        เลขที่ {wht.cert_no} · แบบยื่น{" "}
        {wht.form_type === "pnd3" ? "ภ.ง.ด.3 (บุคคลธรรมดา)" : "ภ.ง.ด.53 (นิติบุคคล)"}
      </p>
      <div className="my-3 space-y-1 border-y border-black py-2.5">
        <p>
          <strong>ผู้มีหน้าที่หักภาษี ณ ที่จ่าย:</strong> {settings.clinic_name} (เลขผู้เสียภาษี{" "}
          {settings.tax_id || "-"})
        </p>
        <p>
          <strong>ที่อยู่:</strong> {settings.address || "-"}
        </p>
      </div>
      <div className="my-3 space-y-1 border-b border-black pb-2.5">
        <p>
          <strong>ผู้ถูกหักภาษี ณ ที่จ่าย:</strong> {wht.payee_name} (เลขผู้เสียภาษี{" "}
          {wht.payee_tax_id})
        </p>
        <p>
          <strong>ที่อยู่:</strong> {wht.payee_address || "-"}
        </p>
      </div>
      <table className="my-3 w-full border-collapse border border-black text-xs">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1.5 text-left">ประเภทเงินได้พึงประเมิน</th>
            <th className="border border-black p-1.5 text-center">วัน/เดือน/ปี ที่จ่าย</th>
            <th className="border border-black p-1.5 text-right">จำนวนเงินที่จ่าย</th>
            <th className="border border-black p-1.5 text-right">
              ภาษีที่หัก ({wht.wht_rate}%)
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-black p-1.5">{wht.income_type}</td>
            <td className="border border-black p-1.5 text-center">
              {formatThaiDate(wht.payment_date)}
            </td>
            <td className="border border-black p-1.5 text-right">
              {formatCurrencyTHB(Number(wht.gross_amount))}
            </td>
            <td className="border border-black p-1.5 text-right font-bold">
              {formatCurrencyTHB(Number(wht.wht_amount))}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 font-semibold">
        รวมเงินภาษีที่หักนำส่ง (ตัวอักษร): ({numberToThaiBahtText(Number(wht.wht_amount))})
      </p>
      <div className="mt-10 flex justify-end">
        <div className="w-60 text-center">
          <div className="border-b border-black pb-8" />
          <p className="mt-1 font-semibold">ผู้จ่ายเงิน / ผู้มีอำนาจลงนาม</p>
          <p className="text-[10px]">วันที่ {formatThaiDate(wht.payment_date)}</p>
        </div>
      </div>
    </div>
  );
}
