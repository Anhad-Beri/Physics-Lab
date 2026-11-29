import type { Vec } from '../core/types';
import { centroid, closeStroke, perimeter, polygonArea } from './polygon';
import { pathLength, rdp } from './smoothing';
import { straightness } from './arrow';

/** Spec 03 §7 thresholds. */
export const LINE_STRAIGHTNESS = 0.95;
export const CIRCLE_CV = 0.12;
export const CIRCLE_ASPECT = 1.3;
export const CORNER_EPS = 0.08;
export const RIGHT_ANGLE_TOL = 18;
export const BASE_LEVEL_TOL = 15;
export const U_DEPTH = 60;
export const U_WIDTH = 80;
/** Mean distance of the outline from its corner polygon / √area: below this the edges are straight. */
export const POLY_FIT = 0.05;

export type Recognized =
  | { kind: 'line'; a: Vec; b: Vec; angleDeg: number; length: number }
  | { kind: 'circle'; c: Vec; r: number }
  | { kind: 'rect'; c: Vec; w: number; h: number; angle: number; corners: Vec[] }
  | { kind: 'triangle'; corners: Vec[]; base: { a: Vec; b: Vec } | null }
  | { kind: 'u'; points: Vec[] }
  | { kind: 'none' };

/** Resample a closed polygon to n evenly spaced points. */
export function resampleClosed(poly: readonly Vec[], n: number): Vec[] {
  const ring = [...poly, poly[0]];
  const L = pathLength(ring);
  if (L === 0) return poly.map((p) => ({ ...p }));
  const step = L / n;
  const out: Vec[] = [{ ...ring[0] }];
  let need = step;
  for (let i = 1; i < ring.length && out.length < n; i++) {
    const a = ring[i - 1];
    const b = ring[i];
    let seg = Math.hypot(b.x - a.x, b.y - a.y);
    let ax = a.x;
    let ay = a.y;
    while (seg >= need && out.length < n) {
      const t = need / seg;
      ax += (b.x - ax) * t;
      ay += (b.y - ay) * t;
      out.push({ x: ax, y: ay });
      seg -= need;
      need = step;
    }
    need -= seg;
  }
  return out;
}

/** sqrt of the principal-axis eigenvalue ratio (1 = round, large = elongated). */
function aspectRatio(pts: readonly Vec[]): number {
  const c = { x: 0, y: 0 };
  for (const p of pts) {
    c.x += p.x / pts.length;
    c.y += p.y / pts.length;
  }
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(1e-9, tr / 2 - disc);
  return Math.sqrt(l1 / l2);
}

/** Interior angle at b (degrees, 0–180). */
function cornerAngle(a: Vec, b: Vec, c: Vec): number {
  const u = { x: a.x - b.x, y: a.y - b.y };
  const v = { x: c.x - b.x, y: c.y - b.y };
  const d = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
  if (!d) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / d))) * 180) / Math.PI;
}

/**
 * Corners of a closed polygon: RDP with ε = 8% of the perimeter on the ring, started at the point
 * farthest from the centroid (always a real corner), then nearly straight joints dropped.
 */
export function corners(poly: readonly Vec[]): Vec[] {
  const ring = resampleClosed(poly, 96);
  const c = centroid(ring);
  let k = 0;
  let best = -1;
  ring.forEach((p, i) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d > best) {
      best = d;
      k = i;
    }
  });
  const rot = [...ring.slice(k), ...ring.slice(0, k), ring[k]];
  const eps = CORNER_EPS * perimeter(ring);
  let cs = rdp(rot, eps).slice(0, -1);
  // Drop joints that are nearly straight (> 155°).
  let changed = true;
  while (changed && cs.length > 3) {
    changed = false;
    for (let i = 0; i < cs.length; i++) {
      const a = cs[(i - 1 + cs.length) % cs.length];
      const b = cs[i];
      const d = cs[(i + 1) % cs.length];
      if (cornerAngle(a, b, d) > 155) {
        cs = cs.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return cs;
}

function circleFit(poly: readonly Vec[]): { c: Vec; r: number; cv: number; aspect: number } {
  const ring = resampleClosed(poly, 64);
  const c = centroid(ring);
  const rs = ring.map((p) => Math.hypot(p.x - c.x, p.y - c.y));
  const r = rs.reduce((s, v) => s + v, 0) / rs.length;
  const sd = Math.sqrt(rs.reduce((s, v) => s + (v - r) ** 2, 0) / rs.length);
  return { c, r, cv: sd / r, aspect: aspectRatio(ring) };
}

function rectFrom(cs: Vec[]): Recognized | null {
  for (let i = 0; i < 4; i++) {
    const ang = cornerAngle(cs[(i + 3) % 4], cs[i], cs[(i + 1) % 4]);
    if (Math.abs(ang - 90) > RIGHT_ANGLE_TOL) return null;
  }
  const len = (i: number) => Math.hypot(cs[(i + 1) % 4].x - cs[i].x, cs[(i + 1) % 4].y - cs[i].y);
  const w = (len(0) + len(2)) / 2;
  const h = (len(1) + len(3)) / 2;
  // Rotation of edge 0 normalised to (−45°, 45°]; swap w/h when edge 0 is the "tall" side.
  let a = Math.atan2(cs[1].y - cs[0].y, cs[1].x - cs[0].x);
  let ww = w;
  let hh = h;
  while (a > Math.PI / 4) {
    a -= Math.PI / 2;
    [ww, hh] = [hh, ww];
  }
  while (a <= -Math.PI / 4) {
    a += Math.PI / 2;
    [ww, hh] = [hh, ww];
  }
  return { kind: 'rect', c: centroid(cs), w: ww, h: hh, angle: a, corners: cs };
}

function triangleFrom(cs: Vec[]): Recognized {
  // Base: the most horizontal edge within 15°, lowest on screen if several.
  let base: { a: Vec; b: Vec } | null = null;
  let bestY = -Infinity;
  for (let i = 0; i < 3; i++) {
    const a = cs[i];
    const b = cs[(i + 1) % 3];
    const tilt = Math.abs((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
    const off = Math.min(tilt, 180 - tilt);
    const third = cs[(i + 2) % 3];
    const y = (a.y + b.y) / 2;
    // The apex must be above the base for it to read as a ramp.
    if (off <= BASE_LEVEL_TOL && third.y < y && y > bestY) {
      bestY = y;
      base = a.x < b.x ? { a, b } : { a: b, b: a };
    }
  }
  return { kind: 'triangle', corners: cs, base };
}

function distToSeg(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** How well a corner polygon explains the outline (0 = perfectly straight edges). */
export function polyFitError(poly: readonly Vec[], cs: readonly Vec[]): number {
  const ring = resampleClosed(poly, 96);
  let sum = 0;
  for (const p of ring) {
    let d = Infinity;
    for (let i = 0; i < cs.length; i++) d = Math.min(d, distToSeg(p, cs[i], cs[(i + 1) % cs.length]));
    sum += d;
  }
  return sum / ring.length / Math.sqrt(Math.max(1, polygonArea(poly)));
}

/** Sum of |turn| and net turn along an open path (radians). */
function turning(pts: readonly Vec[]): { total: number; net: number } {
  let total = 0;
  let net = 0;
  for (let i = 2; i < pts.length; i++) {
    const a1 = Math.atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x);
    const a2 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    total += Math.abs(d);
    net += d;
  }
  return { total, net };
}

/** U / cup: open, both ends > 60 px above the lowest point, wider than 80 px, one smooth bend. */
function isU(pts: readonly Vec[]): boolean {
  if (pts.length < 3) return false;
  const low = Math.max(...pts.map((p) => p.y));
  const a = pts[0];
  const z = pts[pts.length - 1];
  const xs = pts.map((p) => p.x);
  const width = Math.max(...xs) - Math.min(...xs);
  if (low - a.y <= U_DEPTH || low - z.y <= U_DEPTH || width <= U_WIDTH) return false;
  // The lowest point must lie between the ends horizontally (a cup, not a hook).
  const li = pts.findIndex((p) => p.y === low);
  const lx = pts[li].x;
  if (!(lx > Math.min(a.x, z.x) && lx < Math.max(a.x, z.x))) return false;
  // One bend of roughly half a turn, without wiggling back and forth (scribbles).
  const tr = turning(pts);
  return Math.abs(tr.net) > Math.PI * 0.55 && tr.total < Math.abs(tr.net) * 1.35 + 0.3;
}

/** Classify a stroke (spec 03 §7). `pts` = processed (smoothed + simplified) or raw points. */
export function recognize(pts: readonly Vec[]): Recognized {
  if (pts.length < 2) return { kind: 'none' };
  const poly = closeStroke(pts);
  if (!poly) {
    if (straightness(pts) > LINE_STRAIGHTNESS) {
      const a = pts[0];
      const b = pts[pts.length - 1];
      return {
        kind: 'line',
        a: { ...a },
        b: { ...b },
        angleDeg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
        length: Math.hypot(b.x - a.x, b.y - a.y),
      };
    }
    if (isU(pts)) return { kind: 'u', points: pts.map((p) => ({ ...p })) };
    return { kind: 'none' };
  }
  if (poly.length < 3 || polygonArea(poly) < 100) return { kind: 'none' };
  // Straight-edged polygons first: a square also passes the circle CV test (its radius varies ~10%).
  const cs = corners(poly);
  const straightEdges = (cs.length === 3 || cs.length === 4) && polyFitError(poly, cs) < POLY_FIT;
  if (straightEdges && cs.length === 4) {
    const r = rectFrom(cs);
    if (r) return r;
  }
  if (straightEdges && cs.length === 3) return triangleFrom(cs);
  const fit = circleFit(poly);
  if (fit.cv < CIRCLE_CV && fit.aspect < CIRCLE_ASPECT) return { kind: 'circle', c: fit.c, r: fit.r };
  return { kind: 'none' };
}
