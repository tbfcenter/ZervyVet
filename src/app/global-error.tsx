"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/error-monitor";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError({
      message: error.message || "Unhandled global error",
      stack: error.stack,
      digest: error.digest,
      source: "app/global-error.tsx",
    });
  }, [error]);

  return (
    <html lang="th">
      <body className="flex min-h-screen items-center justify-center bg-[#F6F9FA] p-6 font-sans text-[#042130]">
        <div className="w-full max-w-md rounded-2xl border border-[#E5E5E5] bg-white p-6 text-center shadow-sm">
          <h2 className="text-base font-bold">ระบบขัดข้องชั่วคราว</h2>
          <p className="mt-2 text-xs text-[#535862]">
            กรุณากดโหลดหน้าใหม่ หากยังพบปัญหาสามารถแจ้งรหัสอ้างอิงให้ผู้ดูแลระบบได้ทันที
          </p>
          {error.digest && (
            <p className="mt-2 font-mono text-[11px] text-[#666666]">
              Ref: {error.digest}
            </p>
          )}
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={reset}
              className="rounded-full bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
            >
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
