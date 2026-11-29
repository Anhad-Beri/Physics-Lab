import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

/**
 * Doppler (spec 01 §5.6): a source moving at v_s (0–1.5 × v) emits wavefronts at f. Observers ahead and
 * behind hear f' = f·v/(v ∓ v_s); past v the fronts pile into a shock cone (sin θ = v / v_s).
 */
export function dopplerF(f: number, v: number, vs: number, approaching: boolean): number | null {
  const den = approaching ? v - vs : v + vs;
  return den <= 0 ? null : (f * v) / den;
}

/** Mach-cone half angle (rad), or null below the speed of sound. */
export const machAngle = (v: number, vs: number): number | null => (vs > v ? Math.asin(v / vs) : null);

export interface DopplerData extends Record<string, unknown> {
  /** Left end of the track (stage px); the source moves right and wraps. */
  origin: Vec;
  /** Track length (m). */
  W: number;
  f: number;
  /** Wave speed (m/s, scaled for the stage). */
  v: number;
  /** Source speed as a fraction of v. */
  mach: number;
}

interface Front {
  x: number;
  t0: number;
}
interface Runtime {
  t: number;
  /** Source x (m along the track). */
  sx: number;
  fronts: Front[];
  nextEmit: number;
}

const dd = (t: Thing): DopplerData => t.data as DopplerData;
const RT = new WeakMap<Thing, Runtime>();
function rt(t: Thing): Runtime {
  let r = RT.get(t);
  if (!r) {
    r = { t: 0, sx: 0.5, fronts: [], nextEmit: 0 };
    RT.set(t, r);
  }
  return r;
}
export const dopplerState = (t: Thing) => rt(t);

/** Observer positions (m along the track): ahead near the right end, behind near the left. */
export const observers = (d: DopplerData) => ({ ahead: d.W - 0.6, behind: 0.3 });

export function stepDoppler(t: Thing, dt: number): void {
  const d = dd(t);
  const r = rt(t);
  r.t += dt;
  r.sx += d.mach * d.v * dt;
  if (r.sx > d.W - 0.3) {
    r.sx = 0.5;
    r.fronts = [];
  }
  while (r.t >= r.nextEmit) {
    // Exact emission position at the emission time.
    const back = r.t - r.nextEmit;
    r.fronts.push({ x: r.sx - d.mach * d.v * back, t0: r.nextEmit });
    r.nextEmit += 1 / d.f;
  }
  // Drop fronts that have grown past the whole track.
  const maxR = d.W * 1.6;
  r.fronts = r.fronts.filter((q) => d.v * (r.t - q.t0) < maxR);
}

const doppler: EquipmentDef = {
  type: 'doppler',
  label: 'Doppler source',
  icon: '🚑',
  category: 'waves',
  synonyms: ['doppler effect', 'moving source', 'sonic boom', 'shock wave', 'mach cone', 'siren'],
  hint: "Fronts bunch up ahead and spread out behind: f' = f·v/(v ∓ v_s). Above v: a shock cone.",
  layer: 'static',
  create(ctx, at, params = {}) {
    const W = clamp(num(params.W, 12), 4, 15);
    const d: DopplerData = {
      origin: (params.origin as Vec | undefined) ?? {
        x: clamp(Math.round(at.x - (W * PX_PER_M) / 2), 20, STAGE_W - W * PX_PER_M - 20),
        y: clamp(Math.round(at.y), 200, GROUND_Y - 200),
      },
      W,
      f: clamp(num(params.f, 2), 0.5, 5),
      v: clamp(num(params.v, 2), 0.5, 5),
      mach: clamp(num(params.mach, 0.5), 0, 1.5),
    };
    return makeThing(ctx, 'doppler', 'Doppler', d);
  },
  serialize: (t) => {
    const d = dd(t);
    return baseSerialize(t, { origin: d.origin, W: d.W, f: d.f, v: d.v, mach: d.mach });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(doppler.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    stepDoppler(t, dt);
  },
  hitTest(t, p): Hit | null {
    const d = dd(t);
    const sx = d.origin.x + rt(t).sx * PX_PER_M;
    if (Math.hypot(p.x - sx, p.y - d.origin.y) < 26) return { thing: t, point: p, part: 'source' };
    if (p.x < d.origin.x - 10 || p.x > d.origin.x + d.W * PX_PER_M + 10 || Math.abs(p.y - d.origin.y) > 30)
      return null;
    return { thing: t, point: p, part: 'track' };
  },
  moveTo(t, p) {
    const d = dd(t);
    const W = d.W * PX_PER_M;
    d.origin = {
      x: clamp(Math.round(p.x - W / 2), 20, STAGE_W - W - 20),
      y: clamp(Math.round(p.y), 200, GROUND_Y - 200),
    };
  },
  draw(c, t, rc) {
    const d = dd(t);
    const r = rt(t);
    const o = d.origin;
    const W = d.W * PX_PER_M;
    const sx = o.x + r.sx * PX_PER_M;
    c.save();
    // Track.
    c.strokeStyle = 'rgba(255,255,255,.2)';
    c.lineWidth = 2;
    c.setLineDash([6, 6]);
    c.beginPath();
    c.moveTo(o.x, o.y);
    c.lineTo(o.x + W, o.y);
    c.stroke();
    c.setLineDash([]);
    // Wavefronts (clipped to a band around the track).
    c.beginPath();
    c.rect(o.x - 40, o.y - 190, W + 80, 380);
    c.clip();
    c.strokeStyle = 'rgba(124,200,255,.7)';
    c.lineWidth = 1.8;
    for (const q of r.fronts) {
      const R = d.v * (r.t - q.t0) * PX_PER_M;
      if (R <= 0) continue;
      c.beginPath();
      c.arc(o.x + q.x * PX_PER_M, o.y, R, 0, Math.PI * 2);
      c.stroke();
    }
    // Shock cone.
    const th = machAngle(d.v, d.mach * d.v);
    if (th !== null) {
      const len = 900;
      c.strokeStyle = 'rgba(255,120,90,.95)';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(sx - Math.cos(th) * len, o.y - Math.sin(th) * len);
      c.lineTo(sx, o.y);
      c.lineTo(sx - Math.cos(th) * len, o.y + Math.sin(th) * len);
      c.stroke();
    }
    c.restore();
    c.save();
    // Source.
    c.fillStyle = '#ffd166';
    c.beginPath();
    c.arc(sx, o.y, 14, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,.5)';
    c.lineWidth = 2;
    c.stroke();
    // Observers.
    const obs = observers(d);
    const vs = d.mach * d.v;
    const fs = (n: number) => `${Math.round(n * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    const label = (xm: number, approaching: boolean) => {
      const x = o.x + xm * PX_PER_M;
      c.fillStyle = '#9be7c4';
      c.beginPath();
      c.moveTo(x, o.y - 40);
      c.lineTo(x - 10, o.y - 58);
      c.lineTo(x + 10, o.y - 58);
      c.closePath();
      c.fill();
      const fp = dopplerF(d.f, d.v, vs, approaching);
      c.font = `600 ${fs(13)}`;
      c.textAlign = 'center';
      c.fillStyle = rc.theme.text;
      c.fillText(fp === null ? "f' — shock" : `f' = ${fp.toFixed(2)} Hz`, x, o.y - 66);
    };
    label(obs.ahead, true);
    label(obs.behind, false);
    if (th !== null) {
      c.font = `700 ${fs(14)}`;
      c.fillStyle = '#ff8a6a';
      c.textAlign = 'left';
      c.fillText('sonic boom: shock cone', o.x + 4, o.y + 176);
    }
    c.restore();
  },
  props: [
    { key: 'mach', label: 'Source speed (× v)', kind: 'number', min: 0, max: 1.5, step: 0.05 },
    { key: 'f', label: 'Frequency', kind: 'number', min: 0.5, max: 5, step: 0.1, unit: 'Hz' },
    { key: 'v', label: 'Wave speed', kind: 'number', min: 0.5, max: 5, step: 0.1, unit: 'm/s' },
    { key: 'restart', label: '↺ Restart', kind: 'action' },
  ],
  getProp(t, key) {
    return dd(t)[key];
  },
  setProp(t, key, value) {
    const d = dd(t);
    if (key === 'mach') d.mach = clamp(Number(value), 0, 1.5);
    else if (key === 'f') d.f = clamp(Number(value), 0.5, 5);
    else if (key === 'v') d.v = clamp(Number(value), 0.5, 5);
    else if (key === 'restart') RT.delete(t);
  },
  readout(t, rc) {
    const d = dd(t);
    const vs = d.mach * d.v;
    const ahead = dopplerF(d.f, d.v, vs, true);
    const behind = dopplerF(d.f, d.v, vs, false)!;
    return [
      `f = ${rc.fmt(d.f, 'Hz')}  ·  v = ${rc.fmt(d.v, 'm/s')}  ·  v_s = ${rc.fmt(vs, 'm/s')} (${d.mach.toFixed(2)} v)`,
      `ahead f' = f·v/(v − v_s) = ${ahead === null ? 'shock (source outruns its sound)' : rc.fmt(ahead, 'Hz')}`,
      `behind f' = f·v/(v + v_s) = ${rc.fmt(behind, 'Hz')}`,
    ];
  },
  position: (t) => {
    const d = dd(t);
    return { x: d.origin.x + (d.W * PX_PER_M) / 2, y: d.origin.y };
  },
  radius: (t) => (dd(t).W * PX_PER_M) / 2,
};

register(doppler);
