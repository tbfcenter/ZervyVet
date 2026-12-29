export interface Point2D {
  x: number;
  y: number;
}

export interface VhsResult {
  longAxisPx: number;
  shortAxisPx: number;
  vertebraSpanPx: number;
  vertebraCount: number;
  vhs: number;
  dogStatus: "normal" | "borderline" | "enlarged";
  catStatus: "normal" | "enlarged";
}

export function distancePx(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Computes Vertebral Heart Score (VHS) from:
 * - Heart Long Axis (L): carina to cardiac apex
 * - Heart Short Axis (S): perpendicular maximum width
 * - Reference thoracic vertebral span (default 4 vertebrae, e.g. T4-T7)
 */
export function computeVhsScore(params: {
  longAxis: [Point2D, Point2D];
  shortAxis: [Point2D, Point2D];
  vertebraSpan: [Point2D, Point2D];
  vertebraCount?: number;
}): VhsResult | null {
  const count = params.vertebraCount ?? 4;
  const longAxisPx = distancePx(params.longAxis[0], params.longAxis[1]);
  const shortAxisPx = distancePx(params.shortAxis[0], params.shortAxis[1]);
  const vertebraSpanPx = distancePx(params.vertebraSpan[0], params.vertebraSpan[1]);
  if (longAxisPx <= 0 || shortAxisPx <= 0 || vertebraSpanPx <= 0 || count <= 0) {
    return null;
  }
  const oneVertebraPx = vertebraSpanPx / count;
  const vhs = Number(((longAxisPx + shortAxisPx) / oneVertebraPx).toFixed(1));

  // Standard veterinary clinical reference ranges:
  // Dog normal ~8.5-10.5 v (10.6-10.9 borderline, >=11.0 enlarged)
  // Cat normal <= 8.0 v (>8.0 enlarged)
  const dogStatus: VhsResult["dogStatus"] =
    vhs <= 10.5 ? "normal" : vhs < 11.0 ? "borderline" : "enlarged";
  const catStatus: VhsResult["catStatus"] = vhs <= 8.0 ? "normal" : "enlarged";

  return {
    longAxisPx,
    shortAxisPx,
    vertebraSpanPx,
    vertebraCount: count,
    vhs,
    dogStatus,
    catStatus,
  };
}

export function formatMeasuredDistance(params: {
  dxPx: number;
  dyPx: number;
  zoom: number;
  mmPerUnscaledPx?: number | null;
}): string {
  const unscaledDist = Math.hypot(params.dxPx / params.zoom, params.dyPx / params.zoom);
  if (params.mmPerUnscaledPx && params.mmPerUnscaledPx > 0) {
    const mm = unscaledDist * params.mmPerUnscaledPx;
    if (mm >= 100) {
      return `${(mm / 10).toFixed(2)} ซม.`;
    }
    return `${mm.toFixed(1)} มม.`;
  }
  return `${unscaledDist.toFixed(0)} px`;
}
