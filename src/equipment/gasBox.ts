import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, STAGE_W } from '../core/units';
import {
  GAS_R,
  makeGas,
  measuredPressure,
  meanV2,
  setHeight,
  setTemperature,
  speedHistogram,
  stepGas,
  temperatureOf,
  V_REF,
  type GasBox,
} from '../physics/gas';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

/** Performance mode caps the particle count (spec 09 §4). */
let maxParticles = 300;
export function setGasMaxParticles(n: number): void {
  maxParticles = clamp(Math.round(n), 50, 300);
}

const W = 480;
const H = 360;
const LID = 14;
/** Pressure is averaged over windows of this length (s). */
const WINDOW = 2;

interface GasData extends Record<string, unknown> {
  origin: Vec;
  /** Volume as a fraction of the full box (lid height). */
  vol: number;
  n: number;
  T: number;
}

interface Runtime {
  g: GasBox;
  /** Pressure of the last completed window (sim units), or null before the first. */
  pWin: number | null;
  /** Lid target height while being dragged (adiabatic: the moving lid does work). */
  target: number | null;
}

const gd = (t: Thing): GasData => t.data as GasData;
const RT = new WeakMap<Thing, Runtime>();
const countOf = (d: GasData) => Math.min(d.n, maxParticles);

export function gasOf(t: Thing): Runtime {
  const d = gd(t);
  let r = RT.get(t);
  if (!r || r.g.n !== countOf(d)) {
    r = { g: makeGas(countOf(d), W, H * d.vol, d.T, 7), pWin: null, target: null };
    RT.set(t, r);
  }
  return r;
}

/** Display scale: the default box (150 particles, 300 K, full volume) reads 100 kPa. */
const P0 = (150 * V_REF ** 2) / (2 * W * H);
export const toKPa = (p: number) => (p / P0) * 100;

/** Current pressure estimate (sim units): last full window, or the running one. */
export function pressureOf(t: Thing): number {
  const r = gasOf(t);
  return r.g.time > 0.5 || r.pWin === null ? measuredPressure(r.g) : r.pWin;
}

const gas: EquipmentDef = {
  type: 'gasBox',
  label: 'Gas box',
  icon: '🫧',
  category: 'fluids',
  synonyms: [
    'gas',
    'ideal gas',
    'gas particles',
    'pressure',
    'boyle',
    'piston',
    'kinetic theory',
    'molecules',
  ],
  hint: 'Halve the volume → double the pressure (Boyle). Heat it → faster particles, more pressure.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const d: GasData = {
      origin: (params.origin as Vec | undefined) ?? {
        x: clamp(Math.round(at.x - W / 2), 20, STAGE_W - W - 220),
        y: clamp(Math.round(at.y - H / 2), 60, GROUND_Y - H - 20),
      },
      vol: clamp(num(params.vol, 1), 0.3, 1),
      n: clamp(Math.round(num(params.n, 150)), 50, 300),
      T: clamp(num(params.T, 300), 100, 1000),
    };
    return makeThing(ctx, 'gasBox', 'Gas box', d);
  },
  serialize: (t) => {
    const d = gd(t);
    return baseSerialize(t, { origin: d.origin, vol: d.vol, n: d.n, T: d.T });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(gas.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    const r = gasOf(t);
    const g = r.g;
    if (r.target !== null && Math.abs(r.target - g.h) > 0.01) {
      // Dragged lid: move it this step and let collisions with the moving lid do work.
      const dh = clamp(g.h - r.target, -400 * dt, 400 * dt);
      for (let i = 0; i < g.n; i++) g.y[i] -= dh;
      g.h -= dh;
      g.lidV = dh / dt;
    }
    stepGas(g, dt);
    g.lidV = 0;
    if (g.time >= WINDOW) {
      r.pWin = measuredPressure(g);
      g.impulse = 0;
      g.time = 0;
    }
    gd(t).vol = g.h / H;
  },
  hitTest(t, p): Hit | null {
    const d = gd(t);
    const o = d.origin;
    const lidY = o.y + H * (1 - gasOf(t).g.h / H);
    if (p.x >= o.x - 6 && p.x <= o.x + W + 6 && Math.abs(p.y - (lidY - LID / 2)) < 18)
      return { thing: t, point: p, part: 'lid' };
    const inX = p.x >= o.x - 12 && p.x <= o.x + W + 12;
    const nearWall =
      inX &&
      p.y >= o.y - 30 &&
      p.y <= o.y + H + 12 &&
      (p.x < o.x + 4 || p.x > o.x + W - 4 || p.y > o.y + H - 4);
    return nearWall ? { thing: t, point: p, part: 'box' } : null;
  },
  partAt(t, part) {
    const d = gd(t);
    if (part === 'lid') return { x: d.origin.x + W / 2, y: d.origin.y + H - gasOf(t).g.h - LID / 2 };
    return { x: d.origin.x + W / 2, y: d.origin.y + H / 2 };
  },
  moveTo(t, p, part) {
    const d = gd(t);
    if (part === 'lid') {
      gasOf(t).target = clamp(d.origin.y + H - (p.y + LID / 2), H * 0.3, H);
      return;
    }
    d.origin = {
      x: clamp(Math.round(p.x - W / 2), 20, STAGE_W - W - 220),
      y: clamp(Math.round(p.y - H / 2), 60, GROUND_Y - H - 20),
    };
  },
  onGrabEnd(t, part) {
    if (part === 'lid') gasOf(t).target = null;
  },
  draw(c, t, rc) {
    const d = gd(t);
    const { g } = gasOf(t);
    const o = d.origin;
    const top = o.y + H - g.h;
    const vr = Math.sqrt(meanV2(g)) || 1;
    c.save();
    // Box (open top above the lid).
    c.fillStyle = 'rgba(20,28,42,.85)';
    c.fillRect(o.x, top, W, g.h);
    c.strokeStyle = 'rgba(200,215,235,.85)';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(o.x - 2, o.y - 20);
    c.lineTo(o.x - 2, o.y + H + 2);
    c.lineTo(o.x + W + 2, o.y + H + 2);
    c.lineTo(o.x + W + 2, o.y - 20);
    c.stroke();
    // Particles coloured by speed (blue slow → red fast).
    for (let i = 0; i < g.n; i++) {
      const s = clamp(Math.hypot(g.vx[i], g.vy[i]) / (2 * vr), 0, 1);
      c.fillStyle = `hsl(${220 - 210 * s},85%,62%)`;
      c.beginPath();
      c.arc(o.x + g.x[i], top + g.y[i], GAS_R, 0, Math.PI * 2);
      c.fill();
    }
    // Lid (piston) with a handle.
    c.fillStyle = '#9aa4b2';
    c.fillRect(o.x, top - LID, W, LID);
    c.fillRect(o.x + W / 2 - 6, top - LID - 30, 12, 30);
    c.fillRect(o.x + W / 2 - 30, top - LID - 36, 60, 8);
    // Speed histogram (with the 2D Maxwell curve).
    const hx = o.x + W + 30;
    const hy = o.y + H;
    const hw = 170;
    const hh = 120;
    const bins = 14;
    const vMax = 3 * V_REF;
    const hist = speedHistogram(g, bins, vMax);
    const peak = Math.max(1, ...hist);
    c.fillStyle = 'rgba(120,180,255,.7)';
    hist.forEach((n, i) =>
      c.fillRect(hx + (i * hw) / bins + 1, hy - (n / peak) * hh, hw / bins - 2, (n / peak) * hh),
    );
    const s2 = meanV2(g) / 2;
    if (s2 > 0) {
      c.strokeStyle = '#ffd166';
      c.lineWidth = 2;
      c.beginPath();
      const binW = vMax / bins;
      for (let k = 0; k <= 60; k++) {
        const v = (k / 60) * vMax;
        const f = ((g.n * binW * v) / s2) * Math.exp((-v * v) / (2 * s2));
        const x = hx + (v / vMax) * hw;
        const y = hy - (f / peak) * hh;
        if (k) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,.4)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(hx, hy - hh - 6);
    c.lineTo(hx, hy);
    c.lineTo(hx + hw, hy);
    c.stroke();
    c.font = `500 ${Math.round(11 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.fillStyle = rc.theme.textDim;
    c.textAlign = 'center';
    c.fillText('speed →', hx + hw / 2, hy + 14);
    c.fillText('number of particles', hx + hw / 2, hy - hh - 12);
    c.restore();
  },
  props: [
    { key: 'T', label: 'Temperature', kind: 'number', min: 100, max: 1000, step: 10, unit: 'K' },
    { key: 'vol', label: 'Volume', kind: 'number', min: 0.3, max: 1, step: 0.05, unit: '× V₀' },
    { key: 'n', label: 'Particles', kind: 'number', min: 50, max: 300, step: 10 },
  ],
  getProp(t, key) {
    if (key === 'vol') return Math.round((gasOf(t).g.h / H) * 100) / 100;
    return gd(t)[key];
  },
  setProp(t, key, value) {
    const d = gd(t);
    const r = gasOf(t);
    if (key === 'T') {
      d.T = clamp(Number(value), 100, 1000);
      setTemperature(r.g, d.T);
    } else if (key === 'vol') {
      // Slider: an isothermal change (the lid jumps; particles keep their speeds).
      d.vol = clamp(Number(value), 0.3, 1);
      setHeight(r.g, H * d.vol);
    } else if (key === 'n') {
      d.n = clamp(Math.round(Number(value)), 50, 300);
      RT.delete(t);
      return;
    } else return;
    r.g.impulse = 0;
    r.g.time = 0;
    r.pWin = null;
  },
  readout(t, rc) {
    const r = gasOf(t);
    const T = temperatureOf(r.g);
    const V = r.g.h / H;
    const P = toKPa(pressureOf(t));
    return [
      `T = ${rc.fmt(T, 'K')}  ·  V = ${rc.fmt(V)} V₀  ·  P = ${rc.fmt(P, 'kPa')}`,
      `PV/T = ${rc.fmt((P * V) / T)} kPa·V₀/K  (≈ constant)`,
      `N = ${r.g.n} particles (2D model)`,
    ];
  },
  position: (t) => ({ x: gd(t).origin.x + W / 2, y: gd(t).origin.y + H / 2 }),
  radius: () => W / 2,
};

register(gas);
