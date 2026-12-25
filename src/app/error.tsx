"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { reportClientError } from "@/lib/error-monitor";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError({
      message: error.message || "Unhandled route error",
      stack: error.stack,
      digest: error.digest,
      source: "app/error.tsx",
    });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E5E5] bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-bold text-[#042130]">
          เกิดข้อผิดพลาดระหว่างแสดงผลหน้านี้
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#535862]">
          ระบบได้บันทึกข้อผิดพลาดไว้ให้ทีมดูแลแล้ว สามารถกดลองใหม่เพื่อทำงานต่อได้ทันที
        </p>
        {error.digest && (
          <p className="mt-2 font-mono text-[11px] text-[#666666]">
            รหัสอ้างอิง: {error.digest}
          </p>
        )}
        <div className="mt-5 flex justify-center gap-2">
          <Button type="button" onClick={reset}>
            <RefreshCw className="h-4 w-4" />
            ลองโหลดหน้านี้อีกครั้ง
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => window.location.assign("/")}
          >
            กลับหน้าหลัก
          </Button>
        </div>
      </div>
    </div>
  );
}
