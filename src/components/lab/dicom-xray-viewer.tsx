"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as dicomParser from "dicom-parser";
import {
  Contrast,
  Download,
  Move,
  RotateCw,
  Ruler,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  RefreshCw,
} from "lucide-react";

interface DicomMeta {
  modality: string;
  patientName: string;
  studyDate: string;
  rows: number;
  cols: number;
  pixelSpacingMm: [number, number] | null; // [rowSpacing, colSpacing]
}

interface ParsedDicomImage {
  meta: DicomMeta;
  pixels: Float32Array;
  minVal: number;
  maxVal: number;
  defaultCenter: number;
  defaultWidth: number;
  monochrome1: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface Measurement {
  a: Point;
  b: Point;
  distLabel: string;
}

function isDicomUrlOrName(url: string, fileName?: string | null): boolean {
  const target = (fileName || url).toLowerCase();
  return target.includes(".dcm") || target.includes("dicom");
}

function parseDicomBuffer(buffer: ArrayBuffer): ParsedDicomImage {
  const byteArray = new Uint8Array(buffer);
  const dataSet = dicomParser.parseDicom(byteArray);

  const rows = dataSet.uint16("x00280010") ?? 0;
  const cols = dataSet.uint16("x00280011") ?? 0;
  const bitsAllocated = dataSet.uint16("x00280100") ?? 16;
  const pixelRep = dataSet.uint16("x00280103") ?? 0; // 0 = unsigned, 1 = signed
  const photometric = (dataSet.string("x00280004") ?? "MONOCHROME2").trim().toUpperCase();
  const rescaleSlope = Number(dataSet.string("x00281053") ?? "1") || 1;
  const rescaleIntercept = Number(dataSet.string("x00281052") ?? "0") || 0;

  const pixelElement = dataSet.elements.x7fe00010;
  if (!pixelElement || rows === 0 || cols === 0) {
    throw new Error("ไม่พบข้อมูลภาพพิกเซลในไฟล์ DICOM นี้");
  }

  const totalPixels = rows * cols;
  const pixels = new Float32Array(totalPixels);
  let minVal = Infinity;
  let maxVal = -Infinity;

  if (bitsAllocated === 8) {
    const view = new Uint8Array(
      byteArray.buffer,
      byteArray.byteOffset + pixelElement.dataOffset,
      Math.min(totalPixels, pixelElement.length)
    );
    for (let i = 0; i < view.length; i++) {
      const v = view[i] * rescaleSlope + rescaleIntercept;
      pixels[i] = v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  } else {
    const sliced = byteArray.buffer.slice(
      byteArray.byteOffset + pixelElement.dataOffset,
      byteArray.byteOffset + pixelElement.dataOffset + Math.min(totalPixels * 2, pixelElement.length)
    );
    if (pixelRep === 1) {
      const view = new Int16Array(sliced);
      for (let i = 0; i < view.length && i < totalPixels; i++) {
        const v = view[i] * rescaleSlope + rescaleIntercept;
        pixels[i] = v;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    } else {
      const view = new Uint16Array(sliced);
      for (let i = 0; i < view.length && i < totalPixels; i++) {
        const v = view[i] * rescaleSlope + rescaleIntercept;
        pixels[i] = v;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal === maxVal) {
    minVal = 0;
    maxVal = 255;
  }

  const wcStr = (dataSet.string("x00281050") ?? "").split("\\")[0];
  const wwStr = (dataSet.string("x00281051") ?? "").split("\\")[0];
  const parsedWc = wcStr ? Number(wcStr) : NaN;
  const parsedWw = wwStr ? Number(wwStr) : NaN;

  const defaultCenter = Number.isFinite(parsedWc) ? parsedWc : (minVal + maxVal) / 2;
  const defaultWidth = Number.isFinite(parsedWw) && parsedWw > 0 ? parsedWw : maxVal - minVal;

  const psRaw = dataSet.string("x00280030");
  let pixelSpacingMm: [number, number] | null = null;
  if (psRaw) {
    const parts = psRaw.split("\\").map(Number);
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      pixelSpacingMm = [parts[0], parts[1]];
    }
  }

  return {
    meta: {
      modality: dataSet.string("x00080060") ?? "DX",
      patientName: (dataSet.string("x00100010") ?? "-").replace(/\^/g, " "),
      studyDate: dataSet.string("x00080020") ?? "-",
      rows,
      cols,
      pixelSpacingMm,
    },
    pixels,
    minVal,
    maxVal,
    defaultCenter,
    defaultWidth,
    monochrome1: photometric === "MONOCHROME1",
  };
}

interface DicomXrayViewerProps {
  url: string;
  fileName?: string | null;
  title?: string;
  onClose: () => void;
}

export function DicomXrayViewer({
  url,
  fileName,
  title,
  onClose,
}: DicomXrayViewerProps) {
  const isDicom = isDicomUrlOrName(url, fileName);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(isDicom);
  const [error, setError] = useState<string | null>(null);
  const [dicomData, setDicomData] = useState<ParsedDicomImage | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);

  // Viewing controls
  const [mode, setMode] = useState<"pan" | "ruler">("pan");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [invert, setInvert] = useState(false);
  const [brightness, setBrightness] = useState(100); // % for normal images
  const [contrast, setContrast] = useState(100); // % for normal images
  const [winCenter, setWinCenter] = useState(0);
  const [winWidth, setWinWidth] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<Point | null>(null);
  const panStartRef = useRef<Point>({ x: 0, y: 0 });

  // Ruler measurement
  const [activeStart, setActiveStart] = useState<Point | null>(null);
  const [activeEnd, setActiveEnd] = useState<Point | null>(null);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!isDicom) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`โหลดไฟล์ DICOM ไม่สำเร็จ (${res.status})`);
        const buf = await res.arrayBuffer();
        const parsed = parseDicomBuffer(buf);
        if (cancelled) return;
        setDicomData(parsed);
        setWinCenter(parsed.defaultCenter);
        setWinWidth(Math.max(1, parsed.defaultWidth));
        setImgSize({ w: parsed.meta.cols, h: parsed.meta.rows });
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "ไม่สามารถถอดรหัสไฟล์ DICOM นี้ได้ (อาจเป็นรูปแบบบีบอัดเฉพาะ)"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isDicom, url]);

  // Render DICOM pixel array to canvas whenever W/L or invert changes
  useEffect(() => {
    if (!dicomData || !canvasRef.current) return;
    const { meta, pixels, monochrome1 } = dicomData;
    const canvas = canvasRef.current;
    canvas.width = meta.cols;
    canvas.height = meta.rows;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imageData = ctx.createImageData(meta.cols, meta.rows);
    const out = imageData.data;
    const lower = winCenter - winWidth / 2;
    const invW = winWidth > 0 ? 255 / winWidth : 1;
    const doInvert = monochrome1 ? !invert : invert;

    for (let i = 0; i < pixels.length; i++) {
      let val = (pixels[i] - lower) * invW;
      if (val < 0) val = 0;
      else if (val > 255) val = 255;
      const g = doInvert ? 255 - val : val;
      const idx = i * 4;
      out[idx] = g;
      out[idx + 1] = g;
      out[idx + 2] = g;
      out[idx + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
  }, [dicomData, winCenter, winWidth, invert]);

  const computeDistanceLabel = useCallback(
    (a: Point, b: Point): string => {
      const dxPx = b.x - a.x;
      const dyPx = b.y - a.y;
      if (dicomData?.meta.pixelSpacingMm && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const scaleX = dicomData.meta.cols / Math.max(1, rect.width * zoom);
        const scaleY = dicomData.meta.rows / Math.max(1, rect.height * zoom);
        const dxMm = dxPx * scaleX * dicomData.meta.pixelSpacingMm[1];
        const dyMm = dyPx * scaleY * dicomData.meta.pixelSpacingMm[0];
        return `${Math.hypot(dxMm, dyMm).toFixed(1)} มม.`;
      }
      const dist = Math.hypot(dxPx / zoom, dyPx / zoom);
      return `${dist.toFixed(0)} px`;
    },
    [dicomData, zoom]
  );

  function resetView() {
    setZoom(1);
    setRotation(0);
    setInvert(false);
    setPan({ x: 0, y: 0 });
    setBrightness(100);
    setContrast(100);
    if (dicomData) {
      setWinCenter(dicomData.defaultCenter);
      setWinWidth(Math.max(1, dicomData.defaultWidth));
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (mode === "ruler") {
      setActiveStart(pt);
      setActiveEnd(pt);
      setDragging(true);
    } else {
      setDragging(true);
      dragStartRef.current = { x: e.clientX, y: e.clientY };
      panStartRef.current = { ...pan };
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !containerRef.current) return;
    if (mode === "ruler" && activeStart) {
      const rect = containerRef.current.getBoundingClientRect();
      setActiveEnd({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else if (mode === "pan" && dragStartRef.current) {
      setPan({
        x: panStartRef.current.x + (e.clientX - dragStartRef.current.x),
        y: panStartRef.current.y + (e.clientY - dragStartRef.current.y),
      });
    }
  }

  function handlePointerUp() {
    if (!dragging) return;
    setDragging(false);
    if (mode === "ruler" && activeStart && activeEnd) {
      const len = Math.hypot(activeEnd.x - activeStart.x, activeEnd.y - activeStart.y);
      if (len > 8) {
        setMeasurements((prev) => [
          ...prev,
          { a: activeStart, b: activeEnd, distLabel: computeDistanceLabel(activeStart, activeEnd) },
        ]);
      }
      setActiveStart(null);
      setActiveEnd(null);
    }
    dragStartRef.current = null;
  }

  const transformStyle = `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#02121B]/95 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="ตัวดูภาพ X-Ray และ DICOM"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#042130] px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-white">
            {title || "ตัวดูภาพ X-Ray / DICOM"}
          </p>
          <p className="truncate text-[11px] text-[#99F6E4]">
            {dicomData
              ? `DICOM · ${dicomData.meta.modality} · ${dicomData.meta.cols}×${dicomData.meta.rows}px${
                  dicomData.meta.pixelSpacingMm ? " · วัดระยะเป็น มม. จริง" : ""
                } · วันที่ ${dicomData.meta.studyDate}`
              : isDicom
                ? "กำลังอ่านข้อมูลไฟล์ DICOM..."
                : `ภาพรังสี / ไฟล์แนบ${imgSize ? ` · ${imgSize.w}×${imgSize.h}px` : ""}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode("pan")}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${
              mode === "pan"
                ? "bg-[#0D9488] text-white"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
          >
            <Move className="h-3.5 w-3.5" />
            เลื่อนภาพ
          </button>
          <button
            type="button"
            onClick={() => setMode("ruler")}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${
              mode === "ruler"
                ? "bg-[#0D9488] text-white"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            วัดขนาด
          </button>
          {measurements.length > 0 && (
            <button
              type="button"
              onClick={() => setMeasurements([])}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/25 px-2.5 text-xs text-white/90 hover:bg-white/10"
              title="ล้างเส้นวัดทั้งหมด"
            >
              <Trash2 className="h-3.5 w-3.5" />
              ล้าง ({measurements.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            aria-label="ย่อภาพ"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[46px] text-center text-xs font-semibold tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))))}
            aria-label="ขยายภาพ"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="หมุนภาพ 90 องศา"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/25 px-2.5 text-xs hover:bg-white/10"
          >
            <RotateCw className="h-3.5 w-3.5" />
            หมุน
          </button>
          <button
            type="button"
            onClick={() => setInvert((v) => !v)}
            className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
              invert
                ? "bg-[#5EEAD4] text-[#042130]"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
          >
            <Contrast className="h-3.5 w-3.5" />
            กลับสีขาว-ดำ
          </button>
          <button
            type="button"
            onClick={resetView}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/25 px-2.5 text-xs hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            รีเซ็ต
          </button>
          <a
            href={url}
            download={fileName || "xray-image"}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/25 px-2.5 text-xs hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
            ดาวน์โหลด
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างดูภาพ"
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.15 : -0.15;
          setZoom((z) => Math.min(5, Math.max(0.5, Number((z + delta).toFixed(2)))));
        }}
        className={`relative flex flex-1 select-none items-center justify-center overflow-hidden bg-black ${
          mode === "ruler" ? "cursor-crosshair" : dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        {loading && (
          <p className="text-sm text-[#99F6E4]">กำลังถอดรหัสภาพ DICOM...</p>
        )}
        {error && (
          <div className="max-w-md rounded-xl border border-red-400/50 bg-red-950/70 p-4 text-center text-sm text-red-100">
            {error}
          </div>
        )}

        {!loading && !error && isDicom && dicomData && (
          <canvas
            ref={canvasRef}
            style={{ transform: transformStyle }}
            className="max-h-[82vh] max-w-[92vw] object-contain transition-transform duration-75"
          />
        )}

        {!isDicom && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={title || "ภาพ X-Ray"}
            draggable={false}
            onLoad={(e) =>
              setImgSize({
                w: e.currentTarget.naturalWidth,
                h: e.currentTarget.naturalHeight,
              })
            }
            style={{
              transform: transformStyle,
              filter: `brightness(${brightness}%) contrast(${contrast}%)${invert ? " invert(1)" : ""}`,
            }}
            className="max-h-[82vh] max-w-[92vw] object-contain transition-transform duration-75"
          />
        )}

        {/* Measurement SVG Overlay */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          {measurements.map((m, idx) => {
            const mx = (m.a.x + m.b.x) / 2;
            const my = (m.a.y + m.b.y) / 2;
            return (
              <g key={idx}>
                <line
                  x1={m.a.x}
                  y1={m.a.y}
                  x2={m.b.x}
                  y2={m.b.y}
                  stroke="#5EEAD4"
                  strokeWidth={2}
                />
                <circle cx={m.a.x} cy={m.a.y} r={4} fill="#5EEAD4" />
                <circle cx={m.b.x} cy={m.b.y} r={4} fill="#5EEAD4" />
                <rect
                  x={mx - 38}
                  y={my - 22}
                  width={76}
                  height={20}
                  rx={6}
                  fill="#042130"
                  stroke="#5EEAD4"
                  strokeWidth={1}
                />
                <text
                  x={mx}
                  y={my - 8}
                  textAnchor="middle"
                  fill="#5EEAD4"
                  fontSize={11}
                  fontWeight={700}
                >
                  {m.distLabel}
                </text>
              </g>
            );
          })}
          {activeStart && activeEnd && (
            <g>
              <line
                x1={activeStart.x}
                y1={activeStart.y}
                x2={activeEnd.x}
                y2={activeEnd.y}
                stroke="#FDE047"
                strokeWidth={2}
                strokeDasharray="4 3"
              />
              <circle cx={activeStart.x} cy={activeStart.y} r={4} fill="#FDE047" />
              <circle cx={activeEnd.x} cy={activeEnd.y} r={4} fill="#FDE047" />
              <text
                x={(activeStart.x + activeEnd.x) / 2}
                y={(activeStart.y + activeEnd.y) / 2 - 10}
                textAnchor="middle"
                fill="#FDE047"
                fontSize={12}
                fontWeight={700}
              >
                {computeDistanceLabel(activeStart, activeEnd)}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Bottom Window/Level Controls */}
      <div className="flex flex-wrap items-center justify-center gap-6 border-t border-white/15 bg-[#042130] px-4 py-2.5 text-xs">
        {dicomData ? (
          <>
            <label className="flex items-center gap-2">
              <Sun className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>Window Level (ความสว่าง):</span>
              <input
                type="range"
                min={dicomData.minVal}
                max={dicomData.maxVal}
                value={winCenter}
                onChange={(e) => setWinCenter(Number(e.target.value))}
                className="w-36 accent-[#0D9488]"
              />
              <span className="w-14 tabular-nums">{Math.round(winCenter)}</span>
            </label>
            <label className="flex items-center gap-2">
              <Contrast className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>Window Width (คอนทราสต์):</span>
              <input
                type="range"
                min={1}
                max={Math.max(2, Math.round(dicomData.maxVal - dicomData.minVal))}
                value={winWidth}
                onChange={(e) => setWinWidth(Number(e.target.value))}
                className="w-36 accent-[#0D9488]"
              />
              <span className="w-14 tabular-nums">{Math.round(winWidth)}</span>
            </label>
          </>
        ) : (
          <>
            <label className="flex items-center gap-2">
              <Sun className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>ความสว่าง:</span>
              <input
                type="range"
                min={30}
                max={220}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-36 accent-[#0D9488]"
              />
              <span className="w-10 tabular-nums">{brightness}%</span>
            </label>
            <label className="flex items-center gap-2">
              <Contrast className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>คอนทราสต์:</span>
              <input
                type="range"
                min={40}
                max={280}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="w-36 accent-[#0D9488]"
              />
              <span className="w-10 tabular-nums">{contrast}%</span>
            </label>
          </>
        )}
      </div>
    </div>
  );
}
