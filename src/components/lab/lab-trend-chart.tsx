"use client";

import { formatThaiDate } from "@/lib/utils";
import type { LabMetricRange } from "@/lib/lab-reference";

export interface TrendPoint {
  dateIso: string;
  value: number;
  visitNo?: string;
}

interface LabTrendChartProps {
  metric: LabMetricRange;
  points: TrendPoint[];
}

export function LabTrendChart({ metric, points }: LabTrendChartProps) {
  const sorted = [...points].sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  if (sorted.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#CCCCCC] bg-[#FBFBFB] px-4 py-10 text-center text-xs text-[#666666]">
        ยังไม่มีผลตรวจค่า <strong>{metric.label}</strong> สำหรับสัตว์เลี้ยงตัวนี้
      </div>
    );
  }

  const width = 680;
  const height = 240;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 22;
  const padBottom = 42;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const rawValues = sorted.map((p) => p.value);
  const yMinRaw = Math.min(metric.min, ...rawValues);
  const yMaxRaw = Math.max(metric.max, ...rawValues);
  const span = Math.max(yMaxRaw - yMinRaw, 0.5);
  const yMin = Math.max(0, yMinRaw - span * 0.14);
  const yMax = yMaxRaw + span * 0.16;
  const ySpan = Math.max(yMax - yMin, 0.1);

  const xOf = (idx: number) =>
    sorted.length === 1
      ? padLeft + innerW / 2
      : padLeft + (idx / (sorted.length - 1)) * innerW;

  const yOf = (val: number) => padTop + innerH - ((val - yMin) / ySpan) * innerH;

  const bandTop = yOf(metric.max);
  const bandBottom = yOf(metric.min);
  const bandHeight = Math.max(2, bandBottom - bandTop);

  const polyline = sorted
    .map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`)
    .join(" ");

  const yTicks = [yMin, metric.min, metric.max, yMax].filter(
    (v, idx, arr) => arr.findIndex((o) => Math.abs(o - v) < ySpan * 0.05) === idx
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <span className="font-bold text-[#042130]">{metric.label}</span>{" "}
          <span className="text-[#535862]">— {metric.description}</span>
        </div>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          เกณฑ์ปกติ: {metric.min} – {metric.max} {metric.unit}
        </span>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] bg-white p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[360px]"
          role="img"
          aria-label={`กราฟแนวโน้มค่า ${metric.label}`}
        >
          {/* Normal reference band */}
          <rect
            x={padLeft}
            y={bandTop}
            width={innerW}
            height={bandHeight}
            fill="#CCFBF1"
            opacity="0.55"
          />
          <line
            x1={padLeft}
            y1={bandTop}
            x2={padLeft + innerW}
            y2={bandTop}
            stroke="#0D9488"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <line
            x1={padLeft}
            y1={bandBottom}
            x2={padLeft + innerW}
            y2={bandBottom}
            stroke="#0D9488"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {/* Axes */}
          <line
            x1={padLeft}
            y1={padTop}
            x2={padLeft}
            y2={padTop + innerH}
            stroke="#CBD5E1"
            strokeWidth="1"
          />
          <line
            x1={padLeft}
            y1={padTop + innerH}
            x2={padLeft + innerW}
            y2={padTop + innerH}
            stroke="#CBD5E1"
            strokeWidth="1"
          />

          {/* Y ticks */}
          {yTicks.map((tv) => (
            <text
              key={tv.toFixed(2)}
              x={padLeft - 8}
              y={yOf(tv) + 4}
              textAnchor="end"
              fontSize="10"
              fill="#64748B"
            >
              {Number(tv.toFixed(1))}
            </text>
          ))}

          {/* Trend line */}
          {sorted.length > 1 && (
            <polyline
              fill="none"
              stroke="#042130"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polyline}
            />
          )}

          {/* Data points */}
          {sorted.map((p, i) => {
            const cx = xOf(i);
            const cy = yOf(p.value);
            const abnormal = p.value < metric.min || p.value > metric.max;
            return (
              <g key={`${p.dateIso}-${i}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r="6"
                  fill={abnormal ? "#DC2626" : "#0D9488"}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={cy - 10}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="700"
                  fill={abnormal ? "#B91C1C" : "#042130"}
                >
                  {p.value}
                </text>
                <text
                  x={cx}
                  y={padTop + innerH + 18}
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="#64748B"
                >
                  {formatThaiDate(p.dateIso).replace(/\s\d{4}$/, "")}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
