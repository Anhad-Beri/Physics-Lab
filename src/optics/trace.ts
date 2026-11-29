import type { Vec } from '../core/types';

/**
 * 2D ray tracer (spec 01 §7). Elements: flat mirror segments, curved (arc) mirrors, ideal thin
 * lenses (paraxial rule θ_out = θ_in − h/f) and refracting polygons (Snell + TIR, optional
 * dispersion n(λ) = A + B/λ²). Max 24 interactions and 3000 px per ray.
 */
export const MAX_HITS = 24;
export const MAX_LEN = 3000;
const EPS = 1e-6;

/** Cauchy dispersion for crown glass (λ in nm). */
export const CAUCHY_A = 1.5046;
export const CAUCHY_B = 0.0042;
export const cauchyN = (nm: number): number => CAUCHY_A + CAUCHY_B / (nm / 1000) ** 2;

/** White light splits into these 7 wavelengths (nm), red → violet. */
export const WHITE_NM = [650, 600, 575, 530, 480, 445, 410];
export const WHITE = 0;

export interface Ray {
  o: Vec;
  /** Unit direction. */
  d: Vec;
  /** Wavelength (nm); WHITE (0) for undispersed white light. */
  nm: number;
  I: number;
}

export type OpticalElement =
  | { kind: 'mirror'; a: Vec; b: Vec }
  | {
      kind: 'arcMirror';
      c: Vec;
      R: number;
      /** Arc centre angle and half-span (rad). */ mid: number;
      half: number;
    }
  | {
      kind: 'lens';
      c: Vec;
      /** Unit optical axis. */ axis: Vec;
      half: number;
      /** Focal length (px), < 0 diverging. */ f: number;
    }
  | { kind: 'glass'; pts: Vec[]; n: number; dispersive: boolean }
  | { kind: 'absorber'; a: Vec; b: Vec };

export interface RaySegment {
  a: Vec;
  b: Vec;
  nm: number;
  I: number;
}

const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Vec, b: Vec, k = 1): Vec => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const norm = (v: Vec): Vec => {
  const m = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / m, y: v.y / m };
};

/** Reflection r = d − 2(d·n)n. */
export const reflect = (d: Vec, n: Vec): Vec => add(d, n, -2 * dot(d, n));

/** Snell refraction from n1 into n2 across a surface with unit normal n (any orientation); null = TIR. */
export function refract(d: Vec, n: Vec, n1: number, n2: number): Vec | null {
  let nn = n;
  let cosi = -dot(d, nn);
  if (cosi < 0) {
    nn = { x: -n.x, y: -n.y };
    cosi = -cosi;
  }
  const eta = n1 / n2;
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return null;
  return norm(add({ x: d.x * eta, y: d.y * eta }, nn, eta * cosi - Math.sqrt(k)));
}

/** Ray–segment intersection: distance along the ray, or null. */
export function hitSegment(o: Vec, d: Vec, a: Vec, b: Vec): number | null {
  const e = sub(b, a);
  const den = d.x * e.y - d.y * e.x;
  if (Math.abs(den) < 1e-12) return null;
  const w = sub(a, o);
  const t = (w.x * e.y - w.y * e.x) / den;
  const u = (w.x * d.y - w.y * d.x) / den;
  return t > EPS && u >= 0 && u <= 1 ? t : null;
}

function angleIn(a: number, mid: number, half: number): boolean {
  let x = a - mid;
  x = Math.atan2(Math.sin(x), Math.cos(x));
  return Math.abs(x) <= half;
}

/** Ray–arc intersection (nearest t > ε on the arc's span). */
export function hitArc(o: Vec, d: Vec, c: Vec, R: number, mid: number, half: number): number | null {
  const w = sub(o, c);
  const b = dot(w, d);
  const disc = b * b - (dot(w, w) - R * R);
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  for (const t of [-b - s, -b + s]) {
    if (t <= EPS) continue;
    const p = add(o, d, t);
    if (angleIn(Math.atan2(p.y - c.y, p.x - c.x), mid, half)) return t;
  }
  return null;
}

/** Point-in-polygon (even-odd). */
export function inPolygon(p: Vec, pts: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

interface Hit {
  t: number;
  el: OpticalElement;
  /** Edge index for polygons. */
  edge: number;
}

function nearest(o: Vec, d: Vec, els: readonly OpticalElement[]): Hit | null {
  let best: Hit | null = null;
  const take = (t: number | null, el: OpticalElement, edge = -1) => {
    if (t !== null && (!best || t < best.t)) best = { t, el, edge };
  };
  for (const el of els) {
    switch (el.kind) {
      case 'mirror':
      case 'absorber':
        take(hitSegment(o, d, el.a, el.b), el);
        break;
      case 'arcMirror':
        take(hitArc(o, d, el.c, el.R, el.mid, el.half), el);
        break;
      case 'lens': {
        const v = { x: -el.axis.y, y: el.axis.x };
        take(hitSegment(o, d, add(el.c, v, -el.half), add(el.c, v, el.half)), el);
        break;
      }
      case 'glass':
        for (let i = 0; i < el.pts.length; i++)
          take(hitSegment(o, d, el.pts[i], el.pts[(i + 1) % el.pts.length]), el, i);
        break;
    }
  }
  return best;
}

/** Index of refraction of a glass element for a wavelength. */
const glassN = (el: Extract<OpticalElement, { kind: 'glass' }>, nm: number) =>
  el.dispersive ? cauchyN(nm || 550) : el.n;

/** Trace one ray; white rays meeting a dispersive surface split into WHITE_NM colours. */
export function traceRay(
  ray: Ray,
  els: readonly OpticalElement[],
  out: RaySegment[] = [],
  depth = 0,
): RaySegment[] {
  let { o, d } = ray;
  const { nm, I } = ray;
  let left = MAX_LEN;
  for (let k = 0; k < MAX_HITS && left > 0; k++) {
    const h = nearest(o, d, els);
    if (!h || h.t > left) {
      out.push({ a: o, b: add(o, d, left), nm, I });
      return out;
    }
    const p = add(o, d, h.t);
    out.push({ a: o, b: p, nm, I });
    left -= h.t;
    const el = h.el;
    if (el.kind === 'absorber') return out;
    if (el.kind === 'mirror') {
      const e = norm(sub(el.b, el.a));
      d = norm(reflect(d, { x: -e.y, y: e.x }));
    } else if (el.kind === 'arcMirror') {
      d = norm(reflect(d, norm(sub(p, el.c))));
    } else if (el.kind === 'lens') {
      const v = { x: -el.axis.y, y: el.axis.x };
      const along = dot(d, el.axis);
      const u = along >= 0 ? el.axis : { x: -el.axis.x, y: -el.axis.y };
      const da = Math.abs(along);
      if (da < 1e-9) {
        o = p;
        continue;
      }
      const hgt = dot(sub(p, el.c), v);
      const slope = dot(d, v) / da - hgt / el.f;
      d = norm(add(u, v, slope));
    } else {
      // Glass: entering or leaving across edge h.edge.
      if (nm === WHITE && el.dispersive && depth === 0) {
        for (const w of WHITE_NM) traceRay({ o: add(o, d, h.t), d, nm: w, I: I / 2.2 }, els, out, depth + 1);
        // The white segment so far is already in `out`; the colours continue from the surface.
        return out;
      }
      const a = el.pts[h.edge];
      const b = el.pts[(h.edge + 1) % el.pts.length];
      const e = norm(sub(b, a));
      const n = { x: -e.y, y: e.x };
      const probe = add(p, d, 0.5);
      const entering = inPolygon(probe, el.pts);
      const ng = glassN(el, nm);
      const r = entering ? refract(d, n, 1, ng) : refract(d, n, ng, 1);
      d = r ?? norm(reflect(d, n));
    }
    o = add(p, d, 1e-3);
  }
  return out;
}

/** Thin-lens / mirror equation: image distance for object distance d_o (same sign convention, real > 0). */
export function imageDistance(f: number, dO: number): number {
  const inv = 1 / f - 1 / dO;
  return Math.abs(inv) < 1e-12 ? Infinity : 1 / inv;
}

export const magnification = (dO: number, dI: number): number => -dI / dO;

/** sRGB-ish colour of a wavelength (nm) for drawing; WHITE → white. */
export function nmColour(nm: number, a = 1): string {
  if (nm === WHITE) return `rgba(255,255,240,${a})`;
  const stops: [number, number, number, number][] = [
    [410, 140, 80, 255],
    [445, 90, 110, 255],
    [480, 60, 170, 255],
    [530, 80, 230, 110],
    [575, 240, 230, 70],
    [600, 255, 160, 50],
    [650, 255, 70, 60],
  ];
  let s = stops[0];
  for (const x of stops) if (Math.abs(x[0] - nm) < Math.abs(s[0] - nm)) s = x;
  return `rgba(${s[1]},${s[2]},${s[3]},${a})`;
}
