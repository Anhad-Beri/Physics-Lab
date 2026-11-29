import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

/** Slinky (spec 01 §5.6): a longitudinal chain of 40 masses and springs, driven or held at the left end. */
export const SLINKY_N = 40;
const MASS = 0.05;
const DAMP = 0.01;
const MAX_HAND = 0.8;

interface SlinkyData extends Record<string, unknown> {
  origin: Vec;
  /** Rest length (m). */
  L: number;
  /** Spring constant between neighbours (N/m). */
  k: number;
  f: number;
  /** Driver amplitude (cm). */
  A: number;
  driver: boolean;
}

interface Runtime {
  /** Displacement (m) of each mass from rest, and velocity. */
  u: Float64Array;
  v: Float64Array;
  t: number;
  /** Hand offset of the left end (m) while held. */
  held: number | null;
}

const sd = (t: Thing): SlinkyData => t.data as SlinkyData;
const RT = new WeakMap<Thing, Runtime>();
function rt(t: Thing): Runtime {
  let r = RT.get(t);
  if (!r) {
    r = { u: new Float64Array(SLINKY_N), v: new Float64Array(SLINKY_N), t: 0, held: null };
    RT.set(t, r);
  }
  return r;
}

/** Longitudinal wave speed along the chain: v = a·√(k/m), a = rest spacing. */
export function slinkySpeed(L: number, k: number): number {
  return (L / (SLINKY_N - 1)) * Math.sqrt(k / MASS);
}

export const slinkyState = (t: Thing) => rt(t);

export function stepSlinky(t: Thing, dt: number): void {
  const d = sd(t);
  const r = rt(t);
  // ω_max = 2√(k/m): keep h·ω_max < 0.5 (semi-implicit Euler).
  const n = Math.max(1, Math.ceil((dt * 2 * Math.sqrt(d.k / MASS)) / 0.5));
  const h = dt / n;
  const { u, v } = r;
  for (let s = 0; s < n; s++) {
    r.t += h;
    const end = r.held ?? (d.driver ? (d.A / 100) * Math.sin(2 * Math.PI * d.f * r.t) : 0);
    u[0] = end;
    v[0] = 0;
    for (let i = 1; i < SLINKY_N - 1; i++) {
      const F = d.k * (u[i - 1] - 2 * u[i] + u[i + 1]) - DAMP * v[i];
      v[i] += (F / MASS) * h;
    }
    for (let i = 1; i < SLINKY_N - 1; i++) u[i] += v[i] * h;
    u[SLINKY_N - 1] = 0;
  }
}

const slinky: EquipmentDef = {
  type: 'slinky',
  label: 'Slinky',
  icon: '🌀',
  category: 'waves',
  synonyms: ['longitudinal wave', 'longitudinal', 'compression', 'rarefaction', 'spring chain'],
  hint: 'Push and pull the left end: compressions and rarefactions travel along the slinky.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const L = clamp(num(params.L, 8), 3, 14);
    const W = L * PX_PER_M;
    const d: SlinkyData = {
      origin: (params.origin as Vec | undefined) ?? {
        x: clamp(Math.round(at.x - W / 2), 80, STAGE_W - W - 40),
        y: clamp(Math.round(at.y), 100, GROUND_Y - 80),
      },
      L,
      k: clamp(num(params.k, 20), 2, 200),
      f: clamp(num(params.f, 0.5), 0.1, 3),
      A: clamp(num(params.A, 15), 2, 40),
      driver: params.driver === true,
    };
    return makeThing(ctx, 'slinky', 'Slinky', d);
  },
  serialize: (t) => {
    const d = sd(t);
    return baseSerialize(t, { origin: d.origin, L: d.L, k: d.k, f: d.f, A: d.A, driver: d.driver });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(slinky.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    stepSlinky(t, dt);
  },
  hitTest(t, p): Hit | null {
    const d = sd(t);
    const W = d.L * PX_PER_M;
    if (Math.abs(p.y - d.origin.y) > 40) return null;
    const endX = d.origin.x + rt(t).u[0] * PX_PER_M;
    if (Math.abs(p.x - (endX - 18)) < 28) return { thing: t, point: p, part: 'end' };
    if (p.x < d.origin.x - 10 || p.x > d.origin.x + W + 12) return null;
    return { thing: t, point: p, part: 'body' };
  },
  partAt(t, part) {
    const d = sd(t);
    if (part === 'end') return { x: d.origin.x + rt(t).u[0] * PX_PER_M, y: d.origin.y };
    return { x: d.origin.x + (d.L * PX_PER_M) / 2, y: d.origin.y };
  },
  onGrabStart(t, part) {
    if (part === 'end') rt(t).held = rt(t).u[0];
  },
  onGrabEnd(t, part) {
    if (part === 'end') rt(t).held = null;
  },
  moveTo(t, p, part) {
    const d = sd(t);
    if (part === 'end') {
      rt(t).held = clamp((p.x - d.origin.x) / PX_PER_M, -MAX_HAND, MAX_HAND);
      return;
    }
    const W = d.L * PX_PER_M;
    d.origin = {
      x: clamp(Math.round(p.x - W / 2), 80, STAGE_W - W - 40),
      y: clamp(Math.round(p.y), 100, GROUND_Y - 80),
    };
  },
  draw(c, t, rc) {
    const d = sd(t);
    const r = rt(t);
    const o = d.origin;
    const a = (d.L / (SLINKY_N - 1)) * PX_PER_M;
    const xs = Array.from({ length: SLINKY_N }, (_, i) => o.x + i * a + r.u[i] * PX_PER_M);
    c.save();
    // Shading: compression (spacing < rest) warm, rarefaction cool.
    for (let i = 0; i < SLINKY_N - 1; i++) {
      const strain = (xs[i + 1] - xs[i]) / a - 1;
      const s = clamp(Math.abs(strain) * 3, 0, 1);
      if (s < 0.03) continue;
      c.fillStyle = strain < 0 ? `rgba(255,140,90,${0.55 * s})` : `rgba(110,170,255,${0.55 * s})`;
      c.fillRect(xs[i], o.y - 34, xs[i + 1] - xs[i], 68);
    }
    // Coils.
    c.strokeStyle = '#c9d2de';
    c.lineWidth = 2.5;
    for (const x of xs) {
      c.beginPath();
      c.ellipse(x, o.y, 5, 26, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.strokeStyle = 'rgba(201,210,222,.5)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(xs[0], o.y - 26);
    c.lineTo(xs[SLINKY_N - 1], o.y - 26);
    c.moveTo(xs[0], o.y + 26);
    c.lineTo(xs[SLINKY_N - 1], o.y + 26);
    c.stroke();
    // Hand / driver paddle and the fixed wall.
    c.fillStyle = r.held !== null ? rc.theme.accent : d.driver ? '#ffd166' : '#8a94a3';
    c.fillRect(xs[0] - 30, o.y - 22, 22, 44);
    c.fillStyle = '#7d8794';
    c.fillRect(xs[SLINKY_N - 1] + 6, o.y - 40, 10, 80);
    const fs = (n: number) => `${Math.round(n * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.font = `500 ${fs(12)}`;
    c.fillStyle = rc.theme.textDim;
    c.textAlign = 'left';
    c.fillText('compression', o.x, o.y + 54);
    c.fillStyle = 'rgba(255,140,90,.9)';
    c.fillRect(o.x - 14, o.y + 46, 10, 10);
    c.fillStyle = rc.theme.textDim;
    c.fillText('rarefaction', o.x + 110, o.y + 54);
    c.fillStyle = 'rgba(110,170,255,.9)';
    c.fillRect(o.x + 96, o.y + 46, 10, 10);
    c.restore();
  },
  props: [
    { key: 'driver', label: 'Driver on', kind: 'toggle' },
    { key: 'f', label: 'Frequency', kind: 'number', min: 0.1, max: 3, step: 0.05, unit: 'Hz' },
    { key: 'A', label: 'Amplitude', kind: 'number', min: 2, max: 40, step: 1, unit: 'cm' },
    { key: 'k', label: 'Stiffness', kind: 'number', min: 2, max: 200, step: 1, unit: 'N/m' },
    { key: 'calm', label: '〰 Still the slinky', kind: 'action' },
  ],
  getProp(t, key) {
    return sd(t)[key];
  },
  setProp(t, key, value) {
    const d = sd(t);
    if (key === 'driver') d.driver = Boolean(value);
    else if (key === 'f') d.f = clamp(Number(value), 0.1, 3);
    else if (key === 'A') d.A = clamp(Number(value), 2, 40);
    else if (key === 'k') d.k = clamp(Number(value), 2, 200);
    else if (key === 'calm') RT.delete(t);
  },
  readout(t, rc) {
    const d = sd(t);
    const v = slinkySpeed(d.L, d.k);
    const lines = [`wave speed v = ${rc.fmt(v, 'm/s')}`];
    if (d.driver) lines.push(`f = ${rc.fmt(d.f, 'Hz')}  ·  λ = v/f = ${rc.fmt(v / d.f, 'm')}`);
    else lines.push('Grab the left end and push');
    return lines;
  },
  position: (t) => {
    const d = sd(t);
    return { x: d.origin.x + (d.L * PX_PER_M) / 2, y: d.origin.y };
  },
  radius: (t) => (sd(t).L * PX_PER_M) / 2,
};

register(slinky);
