import type { Vec } from '../core/types';

/**
 * Inverse-square fields from point sources (spec 01 §5.5): magnetic poles (N = +, S = −) and electric
 * charges (+ / −) share the maths. Field lines start around positive sources and follow the field
 * with RK4 until they reach a negative source, leave the bounds, or run out of steps.
 */
export interface Source {
  p: Vec;
  /** Signed strength (arbitrary units; the sign picks source / sink). */
  q: number;
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface FieldLine {
  points: Vec[];
  /** How it ended: reached a sink, left the bounds, or hit the step limit / a null point. */
  end: 'sink' | 'out' | 'max';
}

/** Softening (px) so the field stays finite at a source. */
const SOFT = 4;

/** Field vector at p (∝ Σ q·r̂/r²). */
export function fieldAt(sources: readonly Source[], p: Vec): Vec {
  let x = 0;
  let y = 0;
  for (const s of sources) {
    const dx = p.x - s.p.x;
    const dy = p.y - s.p.y;
    const r2 = dx * dx + dy * dy + SOFT * SOFT;
    const k = s.q / (r2 * Math.sqrt(r2));
    x += k * dx;
    y += k * dy;
  }
  return { x, y };
}

/** Unit direction of the field (zero vector at a null point). */
function dir(sources: readonly Source[], p: Vec, sign: number): Vec {
  const f = fieldAt(sources, p);
  const m = Math.hypot(f.x, f.y);
  return m < 1e-12 ? { x: 0, y: 0 } : { x: (sign * f.x) / m, y: (sign * f.y) / m };
}

/** One RK4 step of length h along the (unit) field direction. */
export function rk4Step(sources: readonly Source[], p: Vec, h: number, sign = 1): Vec {
  const k1 = dir(sources, p, sign);
  const k2 = dir(sources, { x: p.x + (h / 2) * k1.x, y: p.y + (h / 2) * k1.y }, sign);
  const k3 = dir(sources, { x: p.x + (h / 2) * k2.x, y: p.y + (h / 2) * k2.y }, sign);
  const k4 = dir(sources, { x: p.x + h * k3.x, y: p.y + h * k3.y }, sign);
  return {
    x: p.x + (h / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x),
    y: p.y + (h / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y),
  };
}

export interface LineOpts {
  /** Lines per unit of |q| (rounded, at least `min`). */
  perUnit: number;
  min?: number;
  /** Start circle radius around each source (px). */
  r0: number;
  /** A line ends within this distance of a sink (px). */
  sinkR: number;
  step?: number;
  maxSteps?: number;
  bounds: Bounds;
  /** Only start lines from these sources (one magnet draws its own lines through the shared field). */
  from?: readonly Source[];
  /** Rotate the start fan (radians), e.g. the magnet's angle. */
  phase?: (s: Source) => number;
}

/** Field lines from every positive source (or from negative ones following −E when there are no positives). */
export function fieldLines(sources: readonly Source[], o: LineOpts): FieldLine[] {
  const pos = sources.filter((s) => s.q > 0);
  const sign = pos.length ? 1 : -1;
  const starts = (pos.length ? pos : sources.filter((s) => s.q < 0)).filter(
    (s) => !o.from || o.from.includes(s),
  );
  const sinks = sources.filter((s) => s.q * sign < 0);
  const h = o.step ?? 6;
  const maxSteps = o.maxSteps ?? 600;
  const out: FieldLine[] = [];
  for (const s of starts) {
    const n = Math.max(o.min ?? 4, Math.round(Math.abs(s.q) * o.perUnit));
    const ph = o.phase?.(s) ?? 0;
    for (let i = 0; i < n; i++) {
      const a = ph + ((i + 0.5) / n) * Math.PI * 2;
      let p = { x: s.p.x + o.r0 * Math.cos(a), y: s.p.y + o.r0 * Math.sin(a) };
      const pts: Vec[] = [s.p, p];
      let end: FieldLine['end'] = 'max';
      for (let k = 0; k < maxSteps; k++) {
        const q = rk4Step(sources, p, h, sign);
        if (q.x === p.x && q.y === p.y) break;
        p = q;
        pts.push(p);
        if (sinks.some((t) => Math.hypot(p.x - t.p.x, p.y - t.p.y) < o.sinkR)) {
          end = 'sink';
          break;
        }
        if (p.x < o.bounds.x0 || p.y < o.bounds.y0 || p.x > o.bounds.x1 || p.y > o.bounds.y1) {
          end = 'out';
          break;
        }
      }
      out.push({ points: pts, end });
    }
  }
  return out;
}

/** Arrow positions along a polyline (every `gap` px): point and unit direction. */
export function arrowsAlong(points: readonly Vec[], gap: number, offset = gap / 2): { p: Vec; d: Vec }[] {
  const out: { p: Vec; d: Vec }[] = [];
  let next = offset;
  let s = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    while (L > 0 && s + L >= next) {
      const u = (next - s) / L;
      out.push({
        p: { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u },
        d: { x: (b.x - a.x) / L, y: (b.y - a.y) / L },
      });
      next += gap;
    }
    s += L;
  }
  return out;
}

/** Coulomb's constant (N·m²/C²). */
export const COULOMB_K = 8.9875e9;

/** Physical Coulomb force magnitude (N) between charges in μC at r metres (positive = repulsion). */
export function coulomb(q1uC: number, q2uC: number, rM: number): number {
  return (COULOMB_K * q1uC * 1e-6 * q2uC * 1e-6) / (rM * rM);
}

/** Electric potential (V) at p (px) from charges in μC at stage positions (100 px/m). */
export function potentialAt(sources: readonly Source[], p: Vec, pxPerM = 100, minR = 0.05): number {
  let v = 0;
  for (const s of sources) {
    const r = Math.max(minR, Math.hypot(p.x - s.p.x, p.y - s.p.y) / pxPerM);
    v += (COULOMB_K * s.q * 1e-6) / r;
  }
  return v;
}

/**
 * Marching squares: line segments where a sampled scalar grid crosses `level`.
 * grid[j * nx + i] is the value at (x0 + i·cell, y0 + j·cell).
 */
export function contourSegments(
  grid: ArrayLike<number>,
  nx: number,
  ny: number,
  x0: number,
  y0: number,
  cell: number,
  level: number,
): [Vec, Vec][] {
  const out: [Vec, Vec][] = [];
  const at = (i: number, j: number) => grid[j * nx + i];
  const lerp = (a: Vec, b: Vec, va: number, vb: number): Vec => {
    const u = va === vb ? 0.5 : (level - va) / (vb - va);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  };
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const p = [
        { x: x0 + i * cell, y: y0 + j * cell },
        { x: x0 + (i + 1) * cell, y: y0 + j * cell },
        { x: x0 + (i + 1) * cell, y: y0 + (j + 1) * cell },
        { x: x0 + i * cell, y: y0 + (j + 1) * cell },
      ];
      const cross: Vec[] = [];
      for (let e = 0; e < 4; e++) {
        const a = e;
        const b = (e + 1) % 4;
        if (v[a] < level !== v[b] < level) cross.push(lerp(p[a], p[b], v[a], v[b]));
      }
      if (cross.length === 2) out.push([cross[0], cross[1]]);
      else if (cross.length === 4) {
        out.push([cross[0], cross[1]]);
        out.push([cross[2], cross[3]]);
      }
    }
  return out;
}
