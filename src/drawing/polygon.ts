import type { Vec } from '../core/types';

/** End within this distance of the start → closed stroke (spec 03 §6). */
export const CLOSE_GAP = 30;
/** px² per m² at 100 px/m. */
export const PX2_PER_M2 = 10000;
/** Refuse shapes larger than this (m²). */
export const MAX_AREA_M2 = 3;
/** Refuse shapes smaller than this (m²): a 10 cm square. */
export const MIN_AREA_M2 = 0.01;
/** Isoperimetric ratio 4πA/P² below this is a thin sliver (circle = 1, 20:1 rectangle ≈ 0.14). */
export const SLIVER_RATIO = 0.08;

/** Signed shoelace area (px²); positive = clockwise on screen (y down). */
export function signedArea(poly: readonly Vec[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export const polygonArea = (poly: readonly Vec[]) => Math.abs(signedArea(poly));

export function perimeter(poly: readonly Vec[]): number {
  let L = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    L += Math.hypot(q.x - p.x, q.y - p.y);
  }
  return L;
}

/** Area centroid (falls back to the vertex mean for degenerate polygons). */
export function centroid(poly: readonly Vec[]): Vec {
  const A = signedArea(poly);
  if (Math.abs(A) < 1e-9) {
    const n = poly.length || 1;
    return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * A), y: cy / (6 * A) };
}

/** Proper intersection of segments ab and cd (shared endpoints don't count). */
export function segmentsCross(a: Vec, b: Vec, c: Vec, d: Vec): Vec | null {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  const e = 1e-9;
  if (t <= e || t >= 1 - e || u <= e || u >= 1 - e) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y };
}

/** True when any two non-adjacent edges of the closed polygon cross. */
export function selfIntersects(poly: readonly Vec[]): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent through the closing edge
      if (segmentsCross(a, b, poly[j], poly[(j + 1) % n])) return true;
    }
  }
  return false;
}

/**
 * Close a stroke into a polygon: either the end is within 30 px of the start, or the path crosses itself
 * (the loop between the crossing is used, tails trimmed). Returns null for open strokes.
 */
export function closeStroke(pts: readonly Vec[]): Vec[] | null {
  if (pts.length < 3) return null;
  const a = pts[0];
  const z = pts[pts.length - 1];
  if (Math.hypot(z.x - a.x, z.y - a.y) < CLOSE_GAP) {
    const poly = pts.slice(0, Math.hypot(z.x - a.x, z.y - a.y) < 1 ? -1 : undefined).map((p) => ({ ...p }));
    return poly.length >= 3 ? poly : null;
  }
  // Self-closing: the last crossing of a later segment over an earlier one.
  for (let j = pts.length - 2; j >= 2; j--) {
    for (let i = 0; i < j - 1; i++) {
      const x = segmentsCross(pts[i], pts[i + 1], pts[j], pts[j + 1]);
      if (x) {
        const loop = [x, ...pts.slice(i + 1, j + 1).map((p) => ({ ...p }))];
        return loop.length >= 3 ? loop : null;
      }
    }
  }
  return null;
}

export type ShapeCheck = { ok: true; areaM2: number } | { ok: false; reason: string };

/** Sanity checks before making a body (spec 03 §6). */
export function checkPolygon(poly: readonly Vec[]): ShapeCheck {
  if (poly.length < 3) return { ok: false, reason: 'Try a simpler shape' };
  if (selfIntersects(poly)) return { ok: false, reason: 'Try a simpler shape (the outline crosses itself)' };
  const A = polygonArea(poly);
  const areaM2 = A / PX2_PER_M2;
  if (areaM2 > MAX_AREA_M2) return { ok: false, reason: 'That shape is too big (max 3 m²). Draw it smaller' };
  if (areaM2 < MIN_AREA_M2) return { ok: false, reason: 'That shape is too small. Draw it bigger' };
  const P = perimeter(poly);
  if ((4 * Math.PI * A) / (P * P) < SLIVER_RATIO)
    return { ok: false, reason: 'That shape is too thin. Use the solid pen for a track instead' };
  return { ok: true, areaM2 };
}
