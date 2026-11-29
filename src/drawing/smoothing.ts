import type { Vec } from '../core/types';

/** Total polyline length (px). */
export function pathLength(pts: readonly Vec[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

/**
 * Chaikin corner cutting (spec 03 §1: 2 iterations). Endpoints are kept so strokes start and end where
 * the user drew them; a closed polyline is smoothed around the seam.
 */
export function chaikin(pts: readonly Vec[], iterations = 2, closed = false): Vec[] {
  let p = pts.map((q) => ({ x: q.x, y: q.y }));
  if (p.length < 3) return p;
  for (let it = 0; it < iterations; it++) {
    const out: Vec[] = [];
    const n = p.length;
    if (!closed) out.push(p[0]);
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = p[i];
      const b = p[(i + 1) % n];
      out.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      out.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    if (!closed) out.push(p[n - 1]);
    p = out;
  }
  return p;
}

function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  if (L2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer–Douglas–Peucker simplification (iterative: no recursion depth limits). */
export function rdp(pts: readonly Vec[], epsilon: number): Vec[] {
  const n = pts.length;
  if (n < 3) return pts.map((q) => ({ ...q }));
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist(pts[i], pts[s], pts[e]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > epsilon) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push({ ...pts[i] });
  return out;
}

/** ε per tool kind (spec 03 §1). */
export const RDP_EPSILON = { physical: 4, chalk: 1.5 } as const;

/** Full post-processing of a finished stroke: Chaikin ×2 → RDP. */
export function processStroke(raw: readonly Vec[], kind: keyof typeof RDP_EPSILON): Vec[] {
  return rdp(chaikin(raw, 2), RDP_EPSILON[kind]);
}
