import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, NEWTON, PX_PER_M, STAGE_W } from '../core/units';
import { applyBase, baseSerialize, circleBody, makeThing, num, setFrozen } from './base';
import { readoutExtras } from './readoutFor';
import { register } from './registry';

const { Body } = Matter;

/**
 * Orbit sandbox (spec 01 §5.9): a central body pulling every free body with a = GM/r². Scaled units:
 * GM = 12 m³/s² so the circular speed at 3 m is 2 m/s. Launch satellites by dragging from empty space
 * (drag vector = velocity: 1 m of drag = 1 m/s). The sandbox sets g = 0.
 */
export const GM_DEFAULT = 12;
const PLANET_R = 30;
const REACH = 700;
/** Drag length (px) → launch speed (m/s). */
export const LAUNCH_PER_PX = 1 / PX_PER_M;

interface OrbitData extends Record<string, unknown> {
  GM: number;
}

const od = (t: Thing): OrbitData => t.data as OrbitData;
/** Launch drag in progress: start point and current end. */
const DRAG = new WeakMap<Thing, { a: Vec; b: Vec }>();
/** Satellites → the sandbox pulling them (for readouts). */
const PULLED = new WeakMap<Thing, Thing>();

export const centreOf = (t: Thing): Vec => ({ ...t.bodies[0].position });
export const vCirc = (GM: number, rM: number) => Math.sqrt(GM / rM);
export const vEscape = (GM: number, rM: number) => Math.sqrt((2 * GM) / rM);

/** Acceleration (m/s²) toward the centre at distance r (m). */
export const gravityAt = (GM: number, rM: number) => GM / (rM * rM);

/** Velocity (px/step) for a launch drag from a to b. */
export function launchVelocity(a: Vec, b: Vec): Vec {
  const k = (LAUNCH_PER_PX * PX_PER_M) / 60;
  return { x: (b.x - a.x) * k, y: (b.y - a.y) * k };
}

/** Launch a satellite at `at` with velocity v (m/s, stage axes). */
export function launchSatellite(ctx: EquipCtx, at: Vec, v: Vec): Thing | null {
  if (!ctx.spawn) return null;
  const s = ctx.spawn('ball', at, { size: 0.35, mass: 1, material: 'steel' });
  s.name = 'Satellite';
  s.data.trail = true;
  Body.setVelocity(s.bodies[0], { x: (v.x * PX_PER_M) / 60, y: (v.y * PX_PER_M) / 60 });
  return s;
}

/** Predicted path (stage px) for a launch from a with velocity v (m/s), ~`n` steps of 1/60 s. */
export function predictPath(centre: Vec, GM: number, a: Vec, v: Vec, n = 600): Vec[] {
  let x = (a.x - centre.x) / PX_PER_M;
  let y = (a.y - centre.y) / PX_PER_M;
  let vx = v.x;
  let vy = v.y;
  const h = 1 / 60;
  const out: Vec[] = [a];
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(x, y);
    if (r < PLANET_R / PX_PER_M) break;
    const g = gravityAt(GM, r);
    vx -= (g * x * h) / r;
    vy -= (g * y * h) / r;
    x += vx * h;
    y += vy * h;
    if (i % 4 === 0) out.push({ x: centre.x + x * PX_PER_M, y: centre.y + y * PX_PER_M });
  }
  return out;
}

const orbit: EquipmentDef = {
  type: 'orbit',
  label: 'Orbit sandbox',
  icon: '🪐',
  category: 'space',
  synonyms: ['orbit', 'planet', 'satellite', 'gravity well', 'solar system', 'moon', 'space', 'kepler'],
  hint: 'Drag from empty space to launch a satellite (drag = velocity). Try v = v_circ.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const t = makeThing(ctx, 'orbit', 'Planet', { GM: clamp(num(params.GM, GM_DEFAULT), 1, 60) });
    const p = { x: clamp(at.x, 200, STAGE_W - 200), y: clamp(at.y, 200, GROUND_Y - 200) };
    const b = circleBody(p.x, p.y, PLANET_R);
    t.bodies.push(b);
    setFrozen(t, true);
    // The sandbox ignores the global g.
    ctx.world.g = 0;
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(orbit.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, _dt, ctx) {
    const c = centreOf(t);
    const GM = od(t).GM;
    for (const o of ctx.allThings()) {
      if (o === t || o.hidden) continue;
      for (const b of o.bodies) {
        if (b.isStatic) continue;
        const dx = (c.x - b.position.x) / PX_PER_M;
        const dy = (c.y - b.position.y) / PX_PER_M;
        const r = Math.hypot(dx, dy);
        if (r < 0.05) continue;
        const F = b.mass * gravityAt(GM, r);
        Body.applyForce(b, b.position, { x: ((F * dx) / r) * NEWTON, y: ((F * dy) / r) * NEWTON });
        PULLED.set(o, t);
      }
    }
  },
  hitTest(t, p): Hit | null {
    const c = centreOf(t);
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d < PLANET_R + 8) return { thing: t, point: p, part: 'planet', body: t.bodies[0] };
    if (d < REACH) return { thing: t, point: p, part: 'launch' };
    return null;
  },
  // Grabs are offset from partAt (the centre), so moveTo gets centre + (cursor − start).
  partAt: (t) => centreOf(t),
  onGrabStart(t, part, at) {
    if (part === 'launch') DRAG.set(t, { a: { ...at }, b: { ...at } });
  },
  moveTo(t, p, part) {
    const g = DRAG.get(t);
    if (part === 'launch' && g) {
      const c = centreOf(t);
      g.b = { x: g.a.x + p.x - c.x, y: g.a.y + p.y - c.y };
      return;
    }
    Body.setPosition(t.bodies[0], { x: clamp(p.x, 200, STAGE_W - 200), y: clamp(p.y, 200, GROUND_Y - 200) });
  },
  onGrabEnd(t, part, ctx) {
    const g = DRAG.get(t);
    DRAG.delete(t);
    if (part !== 'launch' || !g) return;
    if (Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) < 8) return;
    launchSatellite(ctx, g.a, { x: (g.b.x - g.a.x) * LAUNCH_PER_PX, y: (g.b.y - g.a.y) * LAUNCH_PER_PX });
  },
  draw(c, t, rc) {
    const p = centreOf(t);
    const GM = od(t).GM;
    c.save();
    // Guide ring at the 2 m/s circular orbit (3 m).
    c.strokeStyle = 'rgba(255,255,255,.12)';
    c.setLineDash([4, 8]);
    c.lineWidth = 1;
    c.beginPath();
    c.arc(p.x, p.y, 3 * PX_PER_M, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    const grad = c.createRadialGradient?.(p.x - 8, p.y - 8, 4, p.x, p.y, PLANET_R);
    if (grad) {
      grad.addColorStop(0, '#9ad1ff');
      grad.addColorStop(1, '#2b5fa8');
      c.fillStyle = grad;
    } else c.fillStyle = '#3f7fd6';
    c.beginPath();
    c.arc(p.x, p.y, PLANET_R, 0, Math.PI * 2);
    c.fill();
    // Launch preview: velocity arrow + predicted path.
    const g = DRAG.get(t);
    if (g && Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) >= 8) {
      const v = { x: (g.b.x - g.a.x) * LAUNCH_PER_PX, y: (g.b.y - g.a.y) * LAUNCH_PER_PX };
      c.strokeStyle = 'rgba(255,209,102,.6)';
      c.setLineDash([3, 6]);
      c.beginPath();
      predictPath(p, GM, g.a, v).forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
      c.stroke();
      c.setLineDash([]);
      c.strokeStyle = '#ffd166';
      c.fillStyle = '#ffd166';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(g.a.x, g.a.y);
      c.lineTo(g.b.x, g.b.y);
      c.stroke();
      const L = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
      const ux = (g.b.x - g.a.x) / L;
      const uy = (g.b.y - g.a.y) / L;
      c.beginPath();
      c.moveTo(g.b.x + ux * 6, g.b.y + uy * 6);
      c.lineTo(g.b.x - ux * 8 - uy * 7, g.b.y - uy * 8 + ux * 7);
      c.lineTo(g.b.x - ux * 8 + uy * 7, g.b.y - uy * 8 - ux * 7);
      c.fill();
      const rM = Math.hypot(g.a.x - p.x, g.a.y - p.y) / PX_PER_M;
      c.font = `600 ${Math.round(13 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
      c.textAlign = 'left';
      c.fillText(
        `v = ${Math.hypot(v.x, v.y).toFixed(2)} m/s  (v_circ ${vCirc(GM, rM).toFixed(2)})`,
        g.b.x + 12,
        g.b.y - 10,
      );
    }
    c.font = `500 ${Math.round(11 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.fillStyle = rc.theme.textDim;
    c.textAlign = 'center';
    c.fillText('scaled units', p.x, p.y + PLANET_R + 16);
    c.restore();
  },
  props: [
    { key: 'GM', label: 'Planet strength GM', kind: 'number', min: 1, max: 60, step: 1, unit: 'm³/s²' },
  ],
  getProp(t, key) {
    return od(t)[key];
  },
  setProp(t, key, value) {
    if (key === 'GM') od(t).GM = clamp(Number(value), 1, 60);
  },
  readout(t, rc) {
    const GM = od(t).GM;
    return [`GM = ${rc.fmt(GM, 'm³/s²')} (scaled)`, `v_circ at 3 m = ${rc.fmt(vCirc(GM, 3), 'm/s')}`];
  },
  twoHand: undefined,
};

register(orbit);

// Satellite readouts: r, v, v_circ, escape speed.
readoutExtras.push((t, rc) => {
  const s = PULLED.get(t);
  const b = t.bodies[0];
  if (!s || !b || b.isStatic || s.hidden) return [];
  const c = centreOf(s);
  const r = Math.hypot(b.position.x - c.x, b.position.y - c.y) / PX_PER_M;
  const v = (Math.hypot(b.velocity.x, b.velocity.y) * 60) / PX_PER_M;
  const GM = od(s).GM;
  return [
    `r = ${rc.fmt(r, 'm')}  ·  v = ${rc.fmt(v, 'm/s')}`,
    `v_circ = √(GM/r) = ${rc.fmt(vCirc(GM, r), 'm/s')}  ·  v_esc = ${rc.fmt(vEscape(GM, r), 'm/s')}`,
  ];
});
