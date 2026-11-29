import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

/** 1D string (spec 01 §5.6): 200 points, fixed far end, driver at x = 0, light damping. */
export const STRING_POINTS = 200;
const MAX_COURANT = 0.9;
/** Velocity damping (1/s): "light". */
export const STRING_DAMPING = 0.15;
const RESONANCE_TOL = 0.02;

interface StringData extends Record<string, unknown> {
  /** Left (driven) end, stage px. */
  origin: Vec;
  /** Length (m). */
  L: number;
  /** Wave speed (m/s). */
  v: number;
  /** Driver frequency (Hz) and amplitude (cm). */
  f: number;
  A: number;
  driver: boolean;
}

interface Runtime {
  y: Float64Array;
  prev: Float64Array;
  next: Float64Array;
  t: number;
  /** Peak |y| over the last second, per point (for the envelope) and overall. */
  peak: number;
}

const sd = (t: Thing): StringData => t.data as StringData;
const RT = new WeakMap<Thing, Runtime>();

function rt(t: Thing): Runtime {
  let r = RT.get(t);
  if (!r) {
    r = {
      y: new Float64Array(STRING_POINTS),
      prev: new Float64Array(STRING_POINTS),
      next: new Float64Array(STRING_POINTS),
      t: 0,
      peak: 0,
    };
    RT.set(t, r);
  }
  return r;
}

/** Harmonic n: f_n = n·v / 2L. */
export const harmonic = (n: number, v: number, L: number) => (n * v) / (2 * L);

/** The harmonic the driver is within 2% of, or null. */
export function resonance(f: number, v: number, L: number): number | null {
  const n = Math.max(1, Math.round(f / harmonic(1, v, L)));
  return Math.abs(f - harmonic(n, v, L)) / harmonic(n, v, L) <= RESONANCE_TOL ? n : null;
}

/** Displacements (m) along the string (index 0 = driven end). */
export const displacement = (t: Thing): Float64Array => rt(t).y;

/** Advance the string by dt seconds. */
export function stepString(t: Thing, dt: number): void {
  const d = sd(t);
  const r = rt(t);
  const N = STRING_POINTS;
  const dx = d.L / (N - 1);
  const n = Math.max(1, Math.ceil((d.v * dt) / dx / MAX_COURANT));
  const h = dt / n;
  const C2 = ((d.v * h) / dx) ** 2;
  const sg = (STRING_DAMPING * h) / 2;
  let peak = 0;
  for (let s = 0; s < n; s++) {
    const { y, prev, next } = r;
    for (let i = 1; i < N - 1; i++)
      next[i] = (2 * y[i] - (1 - sg) * prev[i] + C2 * (y[i - 1] - 2 * y[i] + y[i + 1])) / (1 + sg);
    r.t += h;
    next[0] = d.driver ? (d.A / 100) * Math.sin(2 * Math.PI * d.f * r.t) : 0;
    next[N - 1] = 0;
    r.prev = y;
    r.y = next;
    r.next = prev;
  }
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(r.y[i]));
  // Slowly decaying peak so the readout is steady.
  r.peak = Math.max(peak, r.peak * Math.exp(-dt / 1.5));
}

const str: EquipmentDef = {
  type: 'string',
  label: 'Vibrating string',
  icon: '〰️',
  category: 'waves',
  synonyms: ['standing wave', 'standing waves', 'wave string', 'harmonics', 'resonance', 'guitar string'],
  hint: 'Standing waves at f_n = n·v / 2L: tune the driver to a harmonic for resonance.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const L = clamp(num(params.L, 6), 2, 14);
    const W = L * PX_PER_M;
    const d: StringData = {
      origin: (params.origin as Vec | undefined) ?? {
        x: clamp(Math.round(at.x - W / 2), 40, STAGE_W - W - 40),
        y: clamp(Math.round(at.y), 120, GROUND_Y - 120),
      },
      L,
      v: clamp(num(params.v, 6), 1, 20),
      f: clamp(num(params.f, 1), 0.1, 10),
      A: clamp(num(params.A, 2), 0.2, 5),
      driver: params.driver !== false,
    };
    return makeThing(ctx, 'string', 'String', d);
  },
  serialize: (t) => {
    const d = sd(t);
    return baseSerialize(t, { origin: d.origin, L: d.L, v: d.v, f: d.f, A: d.A, driver: d.driver });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(str.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    stepString(t, dt);
  },
  hitTest(t, p): Hit | null {
    const d = sd(t);
    const W = d.L * PX_PER_M;
    if (p.x < d.origin.x - 40 || p.x > d.origin.x + W + 12) return null;
    if (Math.abs(p.y - d.origin.y) > 60) return null;
    return { thing: t, point: p, part: 'string' };
  },
  moveTo(t, p) {
    const d = sd(t);
    const W = d.L * PX_PER_M;
    d.origin = {
      x: clamp(Math.round(p.x - W / 2), 40, STAGE_W - W - 40),
      y: clamp(Math.round(p.y), 120, GROUND_Y - 120),
    };
  },
  draw(c, t, rc) {
    const d = sd(t);
    const r = rt(t);
    const o = d.origin;
    const W = d.L * PX_PER_M;
    const N = STRING_POINTS;
    c.save();
    // Fixed end clamp and driver box.
    c.fillStyle = '#7d8794';
    c.fillRect(o.x + W, o.y - 30, 10, 60);
    c.fillStyle = d.driver ? '#ffd166' : '#6b7280';
    c.fillRect(o.x - 34, o.y - 18 + r.y[0] * PX_PER_M, 30, 36);
    c.strokeStyle = 'rgba(0,0,0,.45)';
    c.lineWidth = 1.5;
    c.strokeRect(o.x - 34, o.y - 18 + r.y[0] * PX_PER_M, 30, 36);
    // Rest line.
    c.strokeStyle = 'rgba(255,255,255,.15)';
    c.setLineDash([4, 6]);
    c.beginPath();
    c.moveTo(o.x, o.y);
    c.lineTo(o.x + W, o.y);
    c.stroke();
    c.setLineDash([]);
    // The string (true scale: 1 cm = 1 px), capped visually at ±80 px.
    c.strokeStyle = rc.theme.accent;
    c.lineWidth = 3;
    c.beginPath();
    for (let i = 0; i < N; i++) {
      const x = o.x + (W * i) / (N - 1);
      const y = o.y + clamp(r.y[i] * PX_PER_M, -80, 80);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.stroke();
    const fs = (n: number) => `${Math.round(n * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    const n = d.driver ? resonance(d.f, d.v, d.L) : null;
    if (n !== null && r.peak > 0.05) {
      const label = `resonance! n = ${n}`;
      c.font = `700 ${fs(15)}`;
      const w = c.measureText(label).width + 24;
      c.fillStyle = 'rgba(255,209,102,.95)';
      c.beginPath();
      c.roundRect?.(o.x + W / 2 - w / 2, o.y - 118, w, 28, 14);
      c.fill();
      c.fillStyle = '#1a1a1a';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, o.x + W / 2, o.y - 104);
    }
    c.font = `500 ${fs(12)}`;
    c.fillStyle = rc.theme.textDim;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillText(`driver ${d.f.toFixed(2)} Hz`, o.x - 40, o.y + 40);
    c.restore();
  },
  props: [
    { key: 'f', label: 'Driver frequency', kind: 'number', min: 0.1, max: 10, step: 0.01, unit: 'Hz' },
    { key: 'v', label: 'Wave speed', kind: 'number', min: 1, max: 20, step: 0.5, unit: 'm/s' },
    { key: 'A', label: 'Driver amplitude', kind: 'number', min: 0.2, max: 5, step: 0.1, unit: 'cm' },
    { key: 'driver', label: 'Driver on', kind: 'toggle' },
    { key: 'nextHarmonic', label: '⏭ Next harmonic', kind: 'action' },
    { key: 'calm', label: '〰 Still the string', kind: 'action' },
  ],
  getProp(t, key) {
    return sd(t)[key];
  },
  setProp(t, key, value) {
    const d = sd(t);
    if (key === 'f') d.f = clamp(Number(value), 0.1, 10);
    else if (key === 'v') d.v = clamp(Number(value), 1, 20);
    else if (key === 'A') d.A = clamp(Number(value), 0.2, 5);
    else if (key === 'driver') d.driver = Boolean(value);
    else if (key === 'nextHarmonic') {
      const f1 = harmonic(1, d.v, d.L);
      const n = Math.floor(d.f / f1 + 1e-6) + 1;
      d.f = Math.round(clamp(n * f1, 0.1, 10) * 1000) / 1000;
    } else if (key === 'calm') RT.delete(t);
  },
  readout(t, rc) {
    const d = sd(t);
    const f1 = harmonic(1, d.v, d.L);
    const fs = [1, 2, 3, 4].map((n) => `${(n * f1).toFixed(2)}`).join(', ');
    const n = d.driver ? resonance(d.f, d.v, d.L) : null;
    return [
      `v = ${rc.fmt(d.v, 'm/s')}  ·  L = ${rc.fmt(d.L, 'm')}  ·  f = ${rc.fmt(d.f, 'Hz')}`,
      `f_n = n·v/2L: ${fs} … Hz`,
      n !== null
        ? `resonance! n = ${n} (λ = ${rc.fmt((2 * d.L) / n, 'm')})`
        : `peak ${rc.fmt(rt(t).peak * 100, 'cm')}`,
    ];
  },
  position: (t) => {
    const d = sd(t);
    return { x: d.origin.x + (d.L * PX_PER_M) / 2, y: d.origin.y };
  },
  radius: (t) => (sd(t).L * PX_PER_M) / 2,
};

register(str);
