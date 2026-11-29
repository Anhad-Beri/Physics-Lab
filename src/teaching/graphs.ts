import type { Thing, Vec } from '../core/types';
import { engineToG } from '../core/units';
import { heightOf, speedOf } from '../equipment/readouts';
import { mainBody } from '../equipment/base';
import type { PhysicsWorld } from '../physics/world';
import type { AccelTracker } from './kinematics';

/** Graph kinds (spec 04 §6). */
export type GraphKind = 'x' | 'y' | 'v' | 'a' | 'E' | 'theta';
export const GRAPH_KINDS: GraphKind[] = ['x', 'y', 'v', 'a', 'E', 'theta'];
export const MAX_GRAPHS = 3;
/** Samples per second (every 2nd fixed step). */
export const GRAPH_HZ = 30;

export interface GraphMeta {
  title: string;
  unit: string;
  series: string[];
}

export const GRAPH_META: Record<GraphKind, GraphMeta> = {
  x: { title: 'x–t', unit: 'm', series: ['x'] },
  y: { title: 'y–t (height)', unit: 'm', series: ['y'] },
  v: { title: 'v–t (speed)', unit: 'm/s', series: ['v'] },
  a: { title: 'a–t', unit: 'm/s²', series: ['a'] },
  E: { title: 'E–t', unit: 'J', series: ['KE', 'PE', 'total'] },
  theta: { title: 'θ–t', unit: '°', series: ['θ'] },
};

/** Voice / command names → kinds ("graph velocity"). Unknown names return null. */
export function graphKindFromName(name: string): GraphKind | null {
  const map: Record<string, GraphKind> = {
    x: 'x',
    position: 'x',
    displacement: 'x',
    y: 'y',
    height: 'y',
    v: 'v',
    velocity: 'v',
    speed: 'v',
    a: 'a',
    acceleration: 'a',
    e: 'E',
    energy: 'E',
    theta: 'theta',
    angle: 'theta',
    θ: 'theta',
  };
  return map[name.toLowerCase()] ?? null;
}

export interface SampleCtx {
  world: PhysicsWorld;
  accel?: AccelTracker | null;
  /** Axes origin (stage px) when axes are on. */
  origin?: Vec | null;
}

/** Current values of a graph's series for a thing, or null when not applicable. */
export function sampleThing(t: Thing, kind: GraphKind, ctx: SampleCtx): number[] | null {
  const b = mainBody(t);
  if (!b) return null;
  switch (kind) {
    case 'x':
      return [(b.position.x - (ctx.origin?.x ?? 0)) / 100];
    case 'y':
      return [ctx.origin ? (ctx.origin.y - b.position.y) / 100 : heightOf(b)];
    case 'v':
      return [speedOf(b)];
    case 'a': {
      const a = ctx.accel?.accel(`${t.id}#${t.bodies.indexOf(b)}`);
      return a ? [Math.hypot(a.ax, a.ay)] : null;
    }
    case 'E': {
      const g = engineToG(ctx.world.engine.gravity.y);
      const v = speedOf(b);
      const KE = 0.5 * b.mass * v * v;
      const PE = b.mass * g * heightOf(b);
      return [KE, PE, KE + PE];
    }
    case 'theta': {
      const anchor = t.data.anchor as Vec | undefined;
      if (t.type !== 'pendulum' || !anchor) return null;
      return [(Math.atan2(b.position.x - anchor.x, b.position.y - anchor.y) * 180) / Math.PI];
    }
  }
}

/** Rolling time series (sim time in s), trimmed to the longest allowed window. */
export class Series {
  t: number[] = [];
  v: number[][] = [];
  constructor(readonly keep = 30) {}
  push(t: number, vals: number[]): void {
    // A rewind (resume from here, undo) makes time go backwards: drop the future.
    while (this.t.length && this.t[this.t.length - 1] >= t - 1e-9) {
      this.t.pop();
      this.v.pop();
    }
    this.t.push(t);
    this.v.push(vals);
    while (this.t.length && this.t[0] < t - this.keep) {
      this.t.shift();
      this.v.shift();
    }
  }
  clear(): void {
    this.t = [];
    this.v = [];
  }
  /** Indices of samples in [t0, t1]. */
  range(t0: number, t1: number): [number, number] {
    let i = 0;
    while (i < this.t.length && this.t[i] < t0) i++;
    let j = this.t.length - 1;
    while (j >= i && this.t[j] > t1) j--;
    return [i, j];
  }
}

/** Least-squares slope of y(t) (tests and readouts). */
export function slope(t: readonly number[], y: readonly number[]): number {
  const n = t.length;
  const mt = t.reduce((s, v) => s + v, 0) / n;
  const my = y.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (t[i] - mt) * (y[i] - my);
    den += (t[i] - mt) ** 2;
  }
  return den ? num / den : 0;
}

/** "Nice" axis ticks covering [lo, hi] with about `n` steps (1-2-5 rule). */
export function niceTicks(
  lo: number,
  hi: number,
  n = 4,
): { min: number; max: number; step: number; ticks: number[] } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi))
    return { min: 0, max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
  if (hi - lo < 1e-9) {
    const pad = Math.max(Math.abs(hi) * 0.1, 0.5);
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  const min = Math.floor(lo / step + 1e-9) * step;
  const max = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 1e-6; v += step)
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  return { min, max, step, ticks };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Widget rectangles: docked graphs stack on the right; pinned ones float beside their object and step
 * down until they overlap nothing placed before them.
 */
export function layoutGraphs(
  items: { pinned: boolean; anchor: Rect | null }[],
  size: { w: number; h: number },
  stage: { w: number; h: number },
): Rect[] {
  const GAP = 12;
  const placed: Rect[] = [];
  let dock = 0;
  for (const it of items) {
    let r: Rect;
    if (!it.pinned || !it.anchor) {
      r = { x: stage.w - size.w - 16, y: 16 + dock * (size.h + GAP), w: size.w, h: size.h };
      dock++;
    } else {
      const a = it.anchor;
      const right = a.x + a.w + 20;
      const x = right + size.w <= stage.w - 8 ? right : Math.max(8, a.x - size.w - 20);
      r = { x, y: Math.max(8, Math.min(stage.h - size.h - 8, a.y - size.h / 2)), w: size.w, h: size.h };
      for (let k = 0; k < 8 && placed.some((p) => overlaps(p, r)); k++)
        r = { ...r, y: Math.min(stage.h - size.h - 8, r.y + size.h + GAP) };
    }
    placed.push(r);
  }
  return placed;
}
