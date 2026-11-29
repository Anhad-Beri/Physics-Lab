import type { Vec } from '../core/types';

/** Fluid presets (kg/m³), spec 01 §5.8. */
export const FLUIDS: { value: string; label: string; rho: number; colour: string }[] = [
  { value: 'water', label: 'Water', rho: 1000, colour: '70,140,230' },
  { value: 'oil', label: 'Oil', rho: 900, colour: '210,170,60' },
  { value: 'salt', label: 'Salt water', rho: 1030, colour: '60,150,200' },
  { value: 'mercury', label: 'Mercury', rho: 13600, colour: '170,175,185' },
];
export const fluidRho = (v: unknown): number => FLUIDS.find((f) => f.value === v)?.rho ?? 1000;

/** Signed-area-free polygon area (absolute). */
export function area(poly: readonly Vec[]): number {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    s += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  return Math.abs(s) / 2;
}

export function polyCentroid(poly: readonly Vec[]): Vec {
  let cx = 0;
  let cy = 0;
  let a2 = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const k = poly[j].x * poly[i].y - poly[i].x * poly[j].y;
    a2 += k;
    cx += (poly[j].x + poly[i].x) * k;
    cy += (poly[j].y + poly[i].y) * k;
  }
  if (Math.abs(a2) < 1e-9) {
    const n = poly.length || 1;
    return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
  }
  return { x: cx / (3 * a2), y: cy / (3 * a2) };
}

/** Sutherland–Hodgman clip against the half-plane where inside(p) holds; `cut` finds the edge crossing. */
function clipHalf(poly: readonly Vec[], inside: (p: Vec) => boolean, cut: (a: Vec, b: Vec) => Vec): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[(i + poly.length - 1) % poly.length];
    const b = poly[i];
    const ia = inside(a);
    const ib = inside(b);
    if (ib) {
      if (!ia) out.push(cut(a, b));
      out.push(b);
    } else if (ia) out.push(cut(a, b));
  }
  return out;
}

const atY =
  (y: number) =>
  (a: Vec, b: Vec): Vec => ({ x: a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x), y });
const atX =
  (x: number) =>
  (a: Vec, b: Vec): Vec => ({ x, y: a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y) });

/** The part of a polygon inside the water box (x0..x1, surface y0 down to the bottom y1; y grows down). */
export function submerged(poly: readonly Vec[], x0: number, x1: number, y0: number, y1: number): Vec[] {
  let p = clipHalf(poly, (q) => q.y >= y0, atY(y0));
  if (p.length) p = clipHalf(p, (q) => q.y <= y1, atY(y1));
  if (p.length) p = clipHalf(p, (q) => q.x >= x0, atX(x0));
  if (p.length) p = clipHalf(p, (q) => q.x <= x1, atX(x1));
  return p.length >= 3 ? p : [];
}

/** Buoyant force (N, upward) on a body: F_b = (ρ_f/ρ_obj)·m·g·(A_sub/A). */
export const buoyantForce = (rhoF: number, rhoObj: number, m: number, g: number, frac: number): number =>
  (rhoF / rhoObj) * m * g * frac;

/** Floating equilibrium: submerged fraction ρ_obj/ρ_f (1 if it sinks). */
export const floatFraction = (rhoObj: number, rhoF: number): number => Math.min(1, rhoObj / rhoF);
