"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as dicomParser from "dicom-parser";
import {
  ArrowUpRight,
  Camera,
  Circle,
  Contrast,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  HeartPulse,
  Move,
  RefreshCw,
  RotateCw,
  Ruler,
  Scale,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  computeVhsScore,
  distancePx,
  formatMeasuredDistance,
  type Point2D,
} from "@/lib/xray-tools";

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

type ToolMode = "pan" | "ruler" | "arrow" | "circle" | "vhs" | "calibrate";
type WindowPreset = "default" | "lung" | "bone" | "soft";

interface Measurement {
  a: Point2D;
  b: Point2D;
  distLabel: string;
}

interface AnnotationShape {
  kind: "arrow" | "circle";
  a: Point2D;
  b: Point2D;
}

const WINDOW_PRESETS: Array<{
  id: WindowPreset;
  label: string;
  brightness: number;
  contrast: number;
  dicomCenterOffset: number; // fraction of range
  dicomWidthFactor: number;
}> = [
  { id: "default", label: "ปกติ", brightness: 100, contrast: 100, dicomCenterOffset: 0, dicomWidthFactor: 1 },
  { id: "lung", label: "ปอด", brightness: 118, contrast: 145, dicomCenterOffset: -0.18, dicomWidthFactor: 0.72 },
  { id: "bone", label: "กระดูก", brightness: 96, contrast: 185, dicomCenterOffset: 0.16, dicomWidthFactor: 0.55 },
  { id: "soft", label: "เนื้อเยื่ออ่อน", brightness: 108, contrast: 122, dicomCenterOffset: 0.04, dicomWidthFactor: 0.85 },
];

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
  const imgRef = useRef<HTMLImageElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(isDicom);
  const [error, setError] = useState<string | null>(null);
  const [dicomData, setDicomData] = useState<ParsedDicomImage | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);

  // Viewing controls
  const [mode, setMode] = useState<ToolMode>("pan");
  const [activePreset, setActivePreset] = useState<WindowPreset>("default");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [invert, setInvert] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [winCenter, setWinCenter] = useState(0);
  const [winWidth, setWinWidth] = useState(1);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  // Multi-touch pinch-to-zoom tracking
  const activePointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragStartRef = useRef<Point2D | null>(null);
  const panStartRef = useRef<Point2D>({ x: 0, y: 0 });

  // Measurements, Annotations, Calibration & VHS
  const [activeStart, setActiveStart] = useState<Point2D | null>(null);
  const [activeEnd, setActiveEnd] = useState<Point2D | null>(null);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [annotations, setAnnotations] = useState<AnnotationShape[]>([]);

  // Scale calibration (for JPG/PNG without DICOM pixelSpacing)
  const [mmPerUnscaledPx, setMmPerUnscaledPx] = useState<number | null>(null);
  const [pendingCalibPx, setPendingCalibPx] = useState<number | null>(null);
  const [calibInputMm, setCalibInputMm] = useState("20");

  // VHS (Vertebral Heart Score): 3 lines [L, S, T4-T7 (4 vertebrae)]
  const [vhsLines, setVhsLines] = useState<Array<[Point2D, Point2D]>>([]);
  const [exporting, setExporting] = useState(false);

  const vhsResult = useMemo(() => {
    if (vhsLines.length < 3) return null;
    return computeVhsScore({
      longAxis: vhsLines[0],
      shortAxis: vhsLines[1],
      vertebraSpan: vhsLines[2],
      vertebraCount: 4,
    });
  }, [vhsLines]);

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
    (a: Point2D, b: Point2D): string => {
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
      return formatMeasuredDistance({ dxPx, dyPx, zoom, mmPerUnscaledPx });
    },
    [dicomData, zoom, mmPerUnscaledPx]
  );

  function applyWindowPreset(presetId: WindowPreset) {
    const p = WINDOW_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setActivePreset(presetId);
    if (dicomData) {
      const span = Math.max(1, dicomData.maxVal - dicomData.minVal);
      setWinCenter(dicomData.defaultCenter + span * p.dicomCenterOffset);
      setWinWidth(Math.max(1, dicomData.defaultWidth * p.dicomWidthFactor));
    } else {
      setBrightness(p.brightness);
      setContrast(p.contrast);
    }
  }

  function resetView() {
    setZoom(1);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setInvert(false);
    setPan({ x: 0, y: 0 });
    setBrightness(100);
    setContrast(100);
    setActivePreset("default");
    if (dicomData) {
      setWinCenter(dicomData.defaultCenter);
      setWinWidth(Math.max(1, dicomData.defaultWidth));
    }
  }

  function clearAllOverlays() {
    setMeasurements([]);
    setAnnotations([]);
    setVhsLines([]);
    setActiveStart(null);
    setActiveEnd(null);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!containerRef.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture errors on synthetic events
    }

    const rect = containerRef.current.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    activePointersRef.current.set(e.pointerId, pt);

    // 2-finger pinch-to-zoom on mobile/tablet
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = distancePx(pts[0], pts[1]);
      pinchStartRef.current = { dist: Math.max(1, dist), zoom };
      setDragging(false);
      setActiveStart(null);
      setActiveEnd(null);
      return;
    }

    if (mode === "pan") {
      setDragging(true);
      dragStartRef.current = { x: e.clientX, y: e.clientY };
      panStartRef.current = { ...pan };
    } else {
      setActiveStart(pt);
      setActiveEnd(pt);
      setDragging(true);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, pt);
    }

    // Handle active 2-finger pinch zoom
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const curDist = distancePx(pts[0], pts[1]);
      const ratio = curDist / pinchStartRef.current.dist;
      const nextZoom = Math.min(5, Math.max(0.5, Number((pinchStartRef.current.zoom * ratio).toFixed(2))));
      setZoom(nextZoom);
      return;
    }

    if (!dragging) return;
    if (mode === "pan" && dragStartRef.current) {
      setPan({
        x: panStartRef.current.x + (e.clientX - dragStartRef.current.x),
        y: panStartRef.current.y + (e.clientY - dragStartRef.current.y),
      });
    } else if (activeStart) {
      setActiveEnd(pt);
    }
  }

  function handlePointerUp(e?: React.PointerEvent<HTMLDivElement>) {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    } else {
      activePointersRef.current.clear();
    }

    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    if (!dragging) return;
    setDragging(false);

    if (activeStart && activeEnd) {
      const len = distancePx(activeStart, activeEnd);
      if (len > 8) {
        if (mode === "ruler") {
          setMeasurements((prev) => [
            ...prev,
            { a: activeStart, b: activeEnd, distLabel: computeDistanceLabel(activeStart, activeEnd) },
          ]);
        } else if (mode === "arrow" || mode === "circle") {
          setAnnotations((prev) => [...prev, { kind: mode, a: activeStart, b: activeEnd }]);
        } else if (mode === "vhs") {
          setVhsLines((prev) => (prev.length >= 3 ? [[activeStart, activeEnd]] : [...prev, [activeStart, activeEnd]]));
        } else if (mode === "calibrate") {
          setPendingCalibPx(len / zoom);
        }
      }
      setActiveStart(null);
      setActiveEnd(null);
    }
    dragStartRef.current = null;
  }

  function confirmCalibration(e: React.FormEvent) {
    e.preventDefault();
    const mm = Number(calibInputMm);
    if (!pendingCalibPx || !Number.isFinite(mm) || mm <= 0) return;
    setMmPerUnscaledPx(mm / pendingCalibPx);
    setPendingCalibPx(null);
    setMode("ruler");
  }

  // Export current viewport (image + filters + flips + annotations + rulers + VHS) as PNG
  async function handleExportAnnotatedPng() {
    if (!containerRef.current) return;
    setExporting(true);
    try {
      const rect = containerRef.current.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const out = document.createElement("canvas");
      out.width = w * dpr;
      out.height = h * dpr;
      const ctx = out.getContext("2d");
      if (!ctx) return;

      ctx.scale(dpr, dpr);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);

      // Draw image or DICOM canvas with current transform & filter
      const sourceEl = isDicom ? canvasRef.current : imgRef.current;
      if (sourceEl) {
        const elRect = sourceEl.getBoundingClientRect();
        const naturalW = isDicom
          ? (canvasRef.current?.width ?? elRect.width)
          : (imgRef.current?.naturalWidth ?? elRect.width);
        const naturalH = isDicom
          ? (canvasRef.current?.height ?? elRect.height)
          : (imgRef.current?.naturalHeight ?? elRect.height);

        const fitScale = Math.min((w * 0.92) / Math.max(1, naturalW), (h * 0.82) / Math.max(1, naturalH), 1);
        const drawW = naturalW * fitScale;
        const drawH = naturalH * fitScale;

        ctx.save();
        ctx.translate(w / 2 + pan.x, h / 2 + pan.y);
        ctx.scale(zoom * (flipH ? -1 : 1), zoom * (flipV ? -1 : 1));
        ctx.rotate((rotation * Math.PI) / 180);
        if (!isDicom) {
          ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)${invert ? " invert(1)" : ""}`;
        }
        ctx.drawImage(sourceEl, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }

      // Draw rulers
      ctx.font = "700 12px sans-serif";
      ctx.textAlign = "center";
      for (const m of measurements) {
        ctx.strokeStyle = "#5EEAD4";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(m.a.x, m.a.y);
        ctx.lineTo(m.b.x, m.b.y);
        ctx.stroke();

        const mx = (m.a.x + m.b.x) / 2;
        const my = (m.a.y + m.b.y) / 2;
        ctx.fillStyle = "#042130";
        ctx.fillRect(mx - 42, my - 22, 84, 20);
        ctx.strokeStyle = "#5EEAD4";
        ctx.lineWidth = 1;
        ctx.strokeRect(mx - 42, my - 22, 84, 20);
        ctx.fillStyle = "#5EEAD4";
        ctx.fillText(m.distLabel, mx, my - 8);
      }

      // Draw arrows & circles
      for (const sh of annotations) {
        ctx.strokeStyle = "#FB923C";
        ctx.fillStyle = "#FB923C";
        ctx.lineWidth = 2.5;
        if (sh.kind === "circle") {
          const r = distancePx(sh.a, sh.b);
          ctx.beginPath();
          ctx.arc(sh.a.x, sh.a.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(sh.a.x, sh.a.y);
          ctx.lineTo(sh.b.x, sh.b.y);
          ctx.stroke();
          const ang = Math.atan2(sh.b.y - sh.a.y, sh.b.x - sh.a.x);
          const head = 12;
          ctx.beginPath();
          ctx.moveTo(sh.b.x, sh.b.y);
          ctx.lineTo(sh.b.x - head * Math.cos(ang - Math.PI / 6), sh.b.y - head * Math.sin(ang - Math.PI / 6));
          ctx.lineTo(sh.b.x - head * Math.cos(ang + Math.PI / 6), sh.b.y - head * Math.sin(ang + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        }
      }

      // Draw VHS lines & score
      const vhsColors = ["#38BDF8", "#F472B6", "#A3E635"];
      const vhsLabels = ["L (แกนยาว)", "S (แกนสั้น)", "T4-T7 (4 ปล้อง)"];
      vhsLines.forEach(([a, b], idx) => {
        ctx.strokeStyle = vhsColors[idx] || "#38BDF8";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.fillStyle = vhsColors[idx] || "#38BDF8";
        ctx.fillText(vhsLabels[idx] || "", (a.x + b.x) / 2, (a.y + b.y) / 2 - 8);
      });

      if (vhsResult) {
        ctx.fillStyle = "rgba(4, 33, 48, 0.9)";
        ctx.fillRect(16, 16, 230, 56);
        ctx.strokeStyle = "#38BDF8";
        ctx.strokeRect(16, 16, 230, 56);
        ctx.textAlign = "left";
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 15px sans-serif";
        ctx.fillText(`VHS = ${vhsResult.vhs} v`, 28, 38);
        ctx.font = "500 11px sans-serif";
        ctx.fillStyle = "#99F6E4";
        ctx.fillText("สุนัขปกติ 8.5–10.5 v | แมว ≤ 8.0 v", 28, 58);
      }

      const dataUrl = out.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${(fileName || "xray").replace(/\.[^.]+$/, "")}-annotated.png`;
      link.click();
    } finally {
      setExporting(false);
    }
  }

  const totalOverlays = measurements.length + annotations.length + vhsLines.length;
  const transformStyle = `translate(${pan.x}px, ${pan.y}px) scale(${zoom * (flipH ? -1 : 1)}, ${zoom * (flipV ? -1 : 1)}) rotate(${rotation}deg)`;

  const vhsStepHint =
    mode === "vhs"
      ? vhsLines.length === 0
        ? "ขั้นตอน 1/3: ลากเส้นแกนยาวหัวใจ (L) จาก Carina ถึงปลายยอดหัวใจ"
        : vhsLines.length === 1
          ? "ขั้นตอน 2/3: ลากเส้นแกนสั้นหัวใจ (S) ตั้งฉากตรงส่วนกว้างสุด"
          : vhsLines.length === 2
            ? "ขั้นตอน 3/3: ลากเทียบความยาวกระดูกสันหลัง 4 ปล้อง (T4–T7)"
            : "คำนวณ VHS เสร็จแล้ว (ลากใหม่เพื่อเริ่มวัดรอบใหม่)"
      : mode === "calibrate"
        ? "ลากเส้นเทียบวัตถุที่ทราบความยาวจริงในภาพ (เช่น เหรียญ หรือไม้บรรทัด)"
        : null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#02121B]/95 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="ตัวดูภาพ X-Ray และ DICOM"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#042130] px-3 py-2 sm:px-4">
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
                : `ภาพรังสี${imgSize ? ` · ${imgSize.w}×${imgSize.h}px` : ""}${
                    mmPerUnscaledPx ? " · เทียบสเกล มม. แล้ว" : ""
                  }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {/* Interactive Tools */}
          <button
            type="button"
            onClick={() => setMode("pan")}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
              mode === "pan"
                ? "bg-[#0D9488] text-white"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
          >
            <Move className="h-3.5 w-3.5" />
            เลื่อน
          </button>
          <button
            type="button"
            onClick={() => setMode("ruler")}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
              mode === "ruler"
                ? "bg-[#0D9488] text-white"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            วัดขนาด
          </button>
          <button
            type="button"
            onClick={() => setMode("arrow")}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
              mode === "arrow"
                ? "bg-[#EA580C] text-white"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
            title="ลากลูกศรชี้จุดผิดปกติ"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            ลูกศร
          </button>
          <button
            type="button"
            onClick={() => setMode("circle")}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
              mode === "circle"
                ? "bg-[#EA580C] text-white"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
            title="ลากวงกลมมาร์กจุดผิดปกติ"
          >
            <Circle className="h-3.5 w-3.5" />
            วงกลม
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("vhs");
              if (vhsLines.length >= 3) setVhsLines([]);
            }}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
              mode === "vhs"
                ? "bg-[#0284C7] text-white"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
            title="วัดขนาดหัวใจสุนัข/แมว (Vertebral Heart Score)"
          >
            <HeartPulse className="h-3.5 w-3.5" />
            VHS
          </button>
          {!dicomData?.meta.pixelSpacingMm && (
            <button
              type="button"
              onClick={() => setMode("calibrate")}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                mode === "calibrate"
                  ? "bg-[#CA8A04] text-white"
                  : mmPerUnscaledPx
                    ? "border border-[#5EEAD4] text-[#5EEAD4] hover:bg-white/10"
                    : "border border-white/25 text-white/90 hover:bg-white/10"
              }`}
              title="เทียบสเกล มม. จริงสำหรับภาพ JPG/PNG"
            >
              <Scale className="h-3.5 w-3.5" />
              เทียบสเกล
            </button>
          )}
          {totalOverlays > 0 && (
            <button
              type="button"
              onClick={clearAllOverlays}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/25 px-2 text-xs text-white/90 hover:bg-white/10"
              title="ล้างเส้นวัดและรอยมาร์กทั้งหมด"
            >
              <Trash2 className="h-3.5 w-3.5" />
              ล้าง ({totalOverlays})
            </button>
          )}

          {/* Zoom / Rotate / Flip / Invert */}
          <div className="mx-0.5 hidden h-5 w-px bg-white/15 sm:block" />
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            aria-label="ย่อภาพ"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[42px] text-center text-xs font-semibold tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))))}
            aria-label="ขยายภาพ"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="หมุนภาพ 90 องศา"
            title="หมุน 90°"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 hover:bg-white/10"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFlipH((v) => !v)}
            aria-label="พลิกภาพซ้าย-ขวา"
            title="พลิกซ้าย-ขวา (Flip H)"
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              flipH
                ? "bg-[#5EEAD4] text-[#042130]"
                : "border border-white/25 hover:bg-white/10"
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFlipV((v) => !v)}
            aria-label="พลิกภาพบน-ล่าง"
            title="พลิกบน-ล่าง (Flip V)"
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              flipV
                ? "bg-[#5EEAD4] text-[#042130]"
                : "border border-white/25 hover:bg-white/10"
            }`}
          >
            <FlipVertical2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setInvert((v) => !v)}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs font-semibold ${
              invert
                ? "bg-[#5EEAD4] text-[#042130]"
                : "border border-white/25 text-white/90 hover:bg-white/10"
            }`}
          >
            <Contrast className="h-3.5 w-3.5" />
            กลับสี
          </button>
          <button
            type="button"
            onClick={resetView}
            title="รีเซ็ตมุมมองและแสง"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleExportAnnotatedPng()}
            disabled={exporting}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0F766E] px-2.5 text-xs font-semibold text-white hover:bg-[#115E59]"
            title="บันทึกภาพพร้อมเส้นวัด/ลูกศร/VHS เป็นไฟล์ PNG"
          >
            <Camera className="h-3.5 w-3.5" />
            {exporting ? "..." : "บันทึกภาพมาร์ก"}
          </button>
          <a
            href={url}
            download={fileName || "xray-image"}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 hover:bg-white/10"
            title="ดาวน์โหลดไฟล์ต้นฉบับ"
          >
            <Download className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างดูภาพ"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25"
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
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.15 : -0.15;
          setZoom((z) => Math.min(5, Math.max(0.5, Number((z + delta).toFixed(2)))));
        }}
        className={`relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden bg-black ${
          mode === "pan" ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-crosshair"
        }`}
      >
        {/* Guided hint bar for VHS / Calibration */}
        {vhsStepHint && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[#5EEAD4]/40 bg-[#042130]/90 px-4 py-1.5 text-center text-xs font-semibold text-[#99F6E4] shadow-lg">
            {vhsStepHint}
          </div>
        )}

        {/* VHS Result Floating Card */}
        {vhsResult && (
          <div className="absolute top-12 left-3 z-20 rounded-xl border border-sky-400/50 bg-[#042130]/95 px-3.5 py-2.5 text-xs shadow-xl">
            <div className="flex items-center justify-between gap-4">
              <span className="font-bold text-sky-300">Vertebral Heart Score (VHS)</span>
              <button
                type="button"
                onClick={() => setVhsLines([])}
                className="text-[11px] text-white/70 hover:text-white"
              >
                วัดใหม่
              </button>
            </div>
            <p className="mt-1 text-lg font-extrabold text-white tabular-nums">
              {vhsResult.vhs} v
            </p>
            <p className="mt-0.5 text-[11px] text-[#99F6E4]">
              สุนัข:{" "}
              <span
                className={
                  vhsResult.dogStatus === "normal"
                    ? "text-emerald-300 font-semibold"
                    : vhsResult.dogStatus === "borderline"
                      ? "text-amber-300 font-semibold"
                      : "text-rose-300 font-semibold"
                }
              >
                {vhsResult.dogStatus === "normal"
                  ? "ปกติ (8.5–10.5 v)"
                  : vhsResult.dogStatus === "borderline"
                    ? "ก้ำกึ่ง (>10.5 v)"
                    : "หัวใจโต (≥11.0 v)"}
              </span>
            </p>
            <p className="text-[11px] text-[#99F6E4]">
              แมว:{" "}
              <span
                className={
                  vhsResult.catStatus === "normal"
                    ? "text-emerald-300 font-semibold"
                    : "text-rose-300 font-semibold"
                }
              >
                {vhsResult.catStatus === "normal" ? "ปกติ (≤ 8.0 v)" : "หัวใจโต (> 8.0 v)"}
              </span>
            </p>
          </div>
        )}

        {/* Scale Calibration Prompt */}
        {pendingCalibPx !== null && (
          <form
            onSubmit={confirmCalibration}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-14 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-400/60 bg-[#042130] px-4 py-2.5 text-xs shadow-2xl"
          >
            <span className="font-semibold text-amber-200">ความยาวจริงของเส้นที่ลาก (มม.):</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={calibInputMm}
              onChange={(e) => setCalibInputMm(e.target.value)}
              className="w-20 rounded-md border border-white/30 bg-black/40 px-2 py-1 text-white"
              autoFocus
            />
            <button
              type="submit"
              className="rounded-md bg-[#0D9488] px-3 py-1 font-semibold text-white hover:bg-[#0F766E]"
            >
              ตกลง
            </button>
            <button
              type="button"
              onClick={() => setPendingCalibPx(null)}
              className="rounded-md border border-white/25 px-2 py-1 text-white/80 hover:bg-white/10"
            >
              ยกเลิก
            </button>
          </form>
        )}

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
            className="pointer-events-none max-h-[82vh] max-w-[92vw] object-contain transition-transform duration-75"
          />
        )}

        {!isDicom && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={url}
            alt={title || "ภาพ X-Ray"}
            crossOrigin="anonymous"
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
            className="pointer-events-none max-h-[82vh] max-w-[92vw] object-contain transition-transform duration-75"
          />
        )}

        {/* Measurement, Annotation & VHS SVG Overlay */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <marker
              id="xray-arrowhead"
              markerWidth="10"
              markerHeight="8"
              refX="8"
              refY="4"
              orient="auto"
            >
              <polygon points="0 0, 10 4, 0 8" fill="#FB923C" />
            </marker>
          </defs>

          {/* Rulers */}
          {measurements.map((m, idx) => {
            const mx = (m.a.x + m.b.x) / 2;
            const my = (m.a.y + m.b.y) / 2;
            return (
              <g key={`m-${idx}`}>
                <line x1={m.a.x} y1={m.a.y} x2={m.b.x} y2={m.b.y} stroke="#5EEAD4" strokeWidth={2} />
                <circle cx={m.a.x} cy={m.a.y} r={4} fill="#5EEAD4" />
                <circle cx={m.b.x} cy={m.b.y} r={4} fill="#5EEAD4" />
                <rect
                  x={mx - 40}
                  y={my - 22}
                  width={80}
                  height={20}
                  rx={6}
                  fill="#042130"
                  stroke="#5EEAD4"
                  strokeWidth={1}
                />
                <text x={mx} y={my - 8} textAnchor="middle" fill="#5EEAD4" fontSize={11} fontWeight={700}>
                  {m.distLabel}
                </text>
              </g>
            );
          })}

          {/* Arrows & Circles */}
          {annotations.map((sh, idx) =>
            sh.kind === "circle" ? (
              <circle
                key={`a-${idx}`}
                cx={sh.a.x}
                cy={sh.a.y}
                r={distancePx(sh.a, sh.b)}
                fill="rgba(251, 146, 60, 0.1)"
                stroke="#FB923C"
                strokeWidth={2.5}
              />
            ) : (
              <line
                key={`a-${idx}`}
                x1={sh.a.x}
                y1={sh.a.y}
                x2={sh.b.x}
                y2={sh.b.y}
                stroke="#FB923C"
                strokeWidth={2.5}
                markerEnd="url(#xray-arrowhead)"
              />
            )
          )}

          {/* VHS Lines */}
          {vhsLines.map(([a, b], idx) => {
            const colors = ["#38BDF8", "#F472B6", "#A3E635"];
            const labels = ["L (แกนยาว)", "S (แกนสั้น)", "T4-T7 (4 ปล้อง)"];
            const color = colors[idx] || "#38BDF8";
            return (
              <g key={`vhs-${idx}`}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={2.5} />
                <circle cx={a.x} cy={a.y} r={4} fill={color} />
                <circle cx={b.x} cy={b.y} r={4} fill={color} />
                <text
                  x={(a.x + b.x) / 2}
                  y={(a.y + b.y) / 2 - 8}
                  textAnchor="middle"
                  fill={color}
                  fontSize={11}
                  fontWeight={700}
                >
                  {labels[idx]}
                </text>
              </g>
            );
          })}

          {/* Active live preview while dragging */}
          {activeStart && activeEnd && (
            <g>
              {mode === "circle" ? (
                <circle
                  cx={activeStart.x}
                  cy={activeStart.y}
                  r={distancePx(activeStart, activeEnd)}
                  fill="rgba(253, 224, 71, 0.12)"
                  stroke="#FDE047"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
              ) : (
                <>
                  <line
                    x1={activeStart.x}
                    y1={activeStart.y}
                    x2={activeEnd.x}
                    y2={activeEnd.y}
                    stroke="#FDE047"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    markerEnd={mode === "arrow" ? "url(#xray-arrowhead)" : undefined}
                  />
                  <circle cx={activeStart.x} cy={activeStart.y} r={4} fill="#FDE047" />
                  <circle cx={activeEnd.x} cy={activeEnd.y} r={4} fill="#FDE047" />
                  {mode === "ruler" && (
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
                  )}
                </>
              )}
            </g>
          )}
        </svg>
      </div>

      {/* Bottom Window Presets + Window/Level Controls */}
      <div className="flex flex-wrap items-center justify-center gap-4 border-t border-white/15 bg-[#042130] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-[#99F6E4] font-semibold">Preset:</span>
          {WINDOW_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyWindowPreset(p.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                activePreset === p.id
                  ? "bg-[#0D9488] text-white"
                  : "border border-white/20 text-white/80 hover:bg-white/10"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {dicomData ? (
          <>
            <label className="flex items-center gap-2">
              <Sun className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>Level:</span>
              <input
                type="range"
                min={dicomData.minVal}
                max={dicomData.maxVal}
                value={winCenter}
                onChange={(e) => {
                  setActivePreset("default");
                  setWinCenter(Number(e.target.value));
                }}
                className="w-28 accent-[#0D9488] sm:w-36"
              />
              <span className="w-12 tabular-nums">{Math.round(winCenter)}</span>
            </label>
            <label className="flex items-center gap-2">
              <Contrast className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>Width:</span>
              <input
                type="range"
                min={1}
                max={Math.max(2, Math.round(dicomData.maxVal - dicomData.minVal))}
                value={winWidth}
                onChange={(e) => {
                  setActivePreset("default");
                  setWinWidth(Number(e.target.value));
                }}
                className="w-28 accent-[#0D9488] sm:w-36"
              />
              <span className="w-12 tabular-nums">{Math.round(winWidth)}</span>
            </label>
          </>
        ) : (
          <>
            <label className="flex items-center gap-2">
              <Sun className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>สว่าง:</span>
              <input
                type="range"
                min={30}
                max={220}
                value={brightness}
                onChange={(e) => {
                  setActivePreset("default");
                  setBrightness(Number(e.target.value));
                }}
                className="w-28 accent-[#0D9488] sm:w-36"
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
                onChange={(e) => {
                  setActivePreset("default");
                  setContrast(Number(e.target.value));
                }}
                className="w-28 accent-[#0D9488] sm:w-36"
              />
              <span className="w-10 tabular-nums">{contrast}%</span>
            </label>
          </>
        )}
      </div>
    </div>
  );
}
