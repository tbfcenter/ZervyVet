"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { QrCode } from "lucide-react";
import { generatePromptPayPayload } from "@/lib/promptpay";
import { formatCurrencyTHB } from "@/lib/utils";

interface PromptPayQrProps {
  promptpayId: string;
  amount: number;
  clinicName: string;
  bankName?: string | null;
  bankAccountName?: string | null;
  bankAccountNo?: string | null;
}

export function PromptPayQr({
  promptpayId,
  amount,
  clinicName,
  bankName,
  bankAccountName,
  bankAccountNo,
}: PromptPayQrProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!promptpayId || amount <= 0) {
      setDataUrl(null);
      return;
    }
    const payload = generatePromptPayPayload(promptpayId, amount);
    if (!payload) {
      setDataUrl(null);
      return;
    }
    let active = true;
    void QRCode.toDataURL(payload, { width: 220, margin: 1 }).then((url) => {
      if (active) setDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [promptpayId, amount]);

  if (!promptpayId && !bankAccountNo) {
    return (
      <p className="text-xs text-[#666666]">
        ตั้งค่าพร้อมเพย์หรือเลขบัญชีบริษัทในหน้า &ldquo;ตั้งค่าคลินิก&rdquo; เพื่อแสดงข้อมูลรับโอนเงิน
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center rounded-xl border border-[#99F6E4] bg-white p-4 text-center">
      <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
        <QrCode className="h-4 w-4 text-[#0D9488]" />
        <span>Thai QR PromptPay ({clinicName})</span>
      </div>
      {promptpayId && dataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={dataUrl}
          alt="QR PromptPay"
          className="my-2 h-44 w-44 rounded-lg border border-[#E5E5E5]"
        />
      ) : promptpayId ? (
        <p className="my-6 text-xs text-[#666666]">ยอดต้องมากกว่า 0 บาท</p>
      ) : null}
      <p className="text-sm font-extrabold text-[#042130]">
        {formatCurrencyTHB(amount)}
      </p>
      {promptpayId && (
        <p className="text-[11px] text-[#666666]">พร้อมเพย์: {promptpayId}</p>
      )}
      {bankAccountNo && (
        <div className="mt-2.5 w-full max-w-xs rounded-lg border border-[#E5E5E5] bg-[#F6F9FA] px-3 py-2 text-xs text-[#042130]">
          <p className="font-bold">
            {bankName || "บัญชีธนาคารบริษัท"} · {bankAccountNo}
          </p>
          {bankAccountName && (
            <p className="text-[11px] text-[#535862]">ชื่อบัญชี: {bankAccountName}</p>
          )}
        </div>
      )}
    </div>
  );
}
