"use client";

export function ZervySplashLoader({
  message = "กำลังเตรียมความพร้อมระบบ...",
}: {
  message?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center bg-[#042130] px-6 text-white"
    >
      <div className="sf-enter flex flex-col items-center text-center">
        {/* Animated Living Zervy Geometric Emblem */}
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className="sf-splash-ring pointer-events-none absolute h-24 w-24 rounded-2xl border border-[#0D9488]/60"
          />
          <div className="sf-logo-breathe relative z-10 flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-[#042130] shadow-2xl">
            {/* Subtle diagonal sheen sweeping across badge */}
            <span
              aria-hidden="true"
              className="sf-logo-sheen pointer-events-none absolute -inset-y-4 w-10 -skew-x-12 bg-gradient-to-r from-transparent via-white/15 to-transparent"
            />
            <svg
              viewBox="0 0 100 100"
              className="relative z-10 h-20 w-20"
              aria-label="Zervy Vet"
              role="img"
            >
              {/* Top-left white geometric stroke */}
              <polygon
                className="sf-z-top"
                points="20,20 63,20 69.5,26.5 20,78 20,64.5 53,30 20,30"
                fill="#FFFFFF"
              />
              {/* Bottom-right white geometric stroke */}
              <polygon
                className="sf-z-bottom"
                points="72.5,29.5 79,36 46.5,70 80,70 80,80 24.5,80"
                fill="#FFFFFF"
              />
              {/* Enterprise Teal precision corner triangle */}
              <polygon
                className="sf-z-teal"
                points="68,20 80,20 80,32"
                fill="#0D9488"
              />
            </svg>
          </div>
        </div>

        <p className="mt-5 text-lg font-bold tracking-tight text-white">
          Zervy Vet
        </p>

        {/* Sleek indeterminate Teal progress rail */}
        <div className="mt-4 h-[3px] w-36 overflow-hidden rounded-full bg-white/15">
          <div className="sf-progress-bar h-full w-1/2 rounded-full bg-[#0D9488]" />
        </div>

        <p className="mt-3 text-xs font-medium text-[#94A3B8]">{message}</p>
      </div>
    </div>
  );
}
