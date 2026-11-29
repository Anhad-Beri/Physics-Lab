import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp, dist } from '../core/math';
import { GROUND_Y, STAGE_W } from '../core/units';
import { massStr } from '../core/format';
import { applyBase, applySurfaceProps, baseSerialize, makeThing, num, setFrozen, setMassKg } from './base';
import { register } from './registry';
import { MASS_STEPS } from './simple';
import { drawAnchor, shade, structureOf, withAlpha } from '../render/draw';

const { Bodies, Body } = Matter;

/** Wheel radius (px). */
export const WHEEL_R = 30;
/** Block size (px). */
const BLOCK = 44;
/** A block can't rise closer than this to the wheel (rope stop, px from the tangent point). */
const MIN_LEN = 40;

interface PulleyData extends Record<string, unknown> {
  /** Wheel centre (fixed). */
  wheel: Vec;
  m1: number;
  m2: number;
  /** Total rope length L1 + L2 (px, tangent point → block centre on each side). */
  total: number;
  /** Initial hanging lengths (px). */
  l1: number;
  l2: number;
  /** Wheel angle (rad, visual). Runtime. */
  phi: number;
  /** Smoothed rope tension (N). Runtime. */
  tension: number;
}

const pd = (t: Thing): PulleyData => t.data as PulleyData;
/** Left rope length at the end of the last step (wheel rotation). */
const LAST_L1 = new WeakMap<Thing, number>();
const invMass = (b: Matter.Body) => (b.isStatic ? 0 : 1 / b.mass);

/** Tangent points: left (mass 1) and right (mass 2). */
export function tangents(w: Vec): [Vec, Vec] {
  return [
    { x: w.x - WHEEL_R, y: w.y },
    { x: w.x + WHEEL_R, y: w.y },
  ];
}

/** Ideal Atwood predictions (spec 01 §5.4): a (positive = m1 down) and rope tension. */
export function atwood(m1: number, m2: number, g: number): { a: number; T: number } {
  return { a: ((m1 - m2) * g) / (m1 + m2), T: (2 * m1 * m2 * g) / (m1 + m2) };
}

function rope(t: Thing): { p: Vec[]; u: Vec[]; L: number[] } {
  const d = pd(t);
  const T = tangents(d.wheel);
  const p = t.bodies.map((b) => b.position);
  const L = p.map((q, i) => dist(q, T[i]));
  const u = p.map((q, i) => ({ x: (T[i].x - q.x) / (L[i] || 1), y: (T[i].y - q.y) / (L[i] || 1) }));
  return { p, u, L };
}

/**
 * The rope over the wheel (after Matter integrates): L1 + L2 ≤ total. When taut, project both blocks
 * back and remove the separating speed along the rope directions, mass-weighted (an ideal massless
 * rope on a frictionless, massless wheel). Returns the tension (N).
 */
export function solvePulley(t: Thing, dt: number): number {
  const ws = t.bodies.map(invMass);
  let T = ropePass(t, dt, ws);
  // Rope stops: neither block goes into the wheel. A stopped block then holds the rope (weight 0).
  let stopped = false;
  for (let i = 0; i < 2; i++) {
    const { L, u } = rope(t);
    if (L[i] < MIN_LEN) {
      const b = t.bodies[i];
      Body.translate(b, { x: -u[i].x * (MIN_LEN - L[i]), y: -u[i].y * (MIN_LEN - L[i]) });
      const vu = b.velocity.x * u[i].x + b.velocity.y * u[i].y;
      if (vu > 0) Body.setVelocity(b, { x: b.velocity.x - vu * u[i].x, y: b.velocity.y - vu * u[i].y });
      ws[i] = 0;
      stopped = true;
    }
  }
  if (stopped) T += ropePass(t, dt, ws);
  return T;
}

function ropePass(t: Thing, dt: number, [w1, w2]: number[]): number {
  const d = pd(t);
  const [b1, b2] = t.bodies;
  const { u, L } = rope(t);
  const C = L[0] + L[1] - d.total;
  if (C <= 0) return 0; // slack
  const w = w1 + w2;
  if (w === 0) return 0;
  Body.translate(b1, { x: (u[0].x * C * w1) / w, y: (u[0].y * C * w1) / w });
  Body.translate(b2, { x: (u[1].x * C * w2) / w, y: (u[1].y * C * w2) / w });
  // dC/dt = −(v1·u1 + v2·u2): positive = the rope is being stretched.
  const sep = -(
    b1.velocity.x * u[0].x +
    b1.velocity.y * u[0].y +
    b2.velocity.x * u[1].x +
    b2.velocity.y * u[1].y
  );
  if (sep <= 0) return 0;
  const j = sep / w; // kg·px/step
  if (w1) Body.setVelocity(b1, { x: b1.velocity.x + j * w1 * u[0].x, y: b1.velocity.y + j * w1 * u[0].y });
  if (w2) Body.setVelocity(b2, { x: b2.velocity.x + j * w2 * u[1].x, y: b2.velocity.y + j * w2 * u[1].y });
  // N·s = j × 0.6 (px/step → m/s); tension = impulse / dt.
  return (j * 0.6) / dt;
}

function block(at: Vec, m: number): Matter.Body {
  const b = Bodies.rectangle(at.x, at.y, BLOCK, BLOCK, { chamfer: { radius: 3 }, inertia: Infinity });
  setMassKg(b, m);
  Body.setInertia(b, Infinity);
  applySurfaceProps(b, 0.2, 0.4);
  return b;
}

const pulley: EquipmentDef = {
  type: 'pulley',
  label: 'Pulley (Atwood)',
  icon: '🛞',
  category: 'mechanics',
  synonyms: ['atwood', 'atwood machine', 'pulleys', 'wheel and rope'],
  hint: 'Two masses over a wheel. Set m1 and m2, then ▶ Release.',
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const l1 = clamp(num(params.l1, 150), MIN_LEN, 600);
    const l2 = clamp(num(params.l2, 450), MIN_LEN, 600);
    const wheel = (params.wheel as Vec | undefined) ?? {
      x: clamp(at.x, 80, STAGE_W - 80),
      y: clamp(at.y, 60, GROUND_Y - Math.max(l1, l2) - BLOCK),
    };
    const d: PulleyData = {
      wheel: { ...wheel },
      m1: clamp(num(params.m1, 3), 0.005, 100),
      m2: clamp(num(params.m2, 1), 0.005, 100),
      l1,
      l2,
      total: l1 + l2,
      phi: 0,
      tension: 0,
    };
    const t = makeThing(ctx, 'pulley', 'Pulley', d);
    const [T1, T2] = tangents(d.wheel);
    t.bodies.push(block({ x: T1.x, y: T1.y + l1 }, d.m1), block({ x: T2.x, y: T2.y + l2 }, d.m2));
    // Starts held: set the masses, then ▶ Release (unless a scene says otherwise).
    if (params.frozen !== false) setFrozen(t, true);
    return t;
  },
  serialize: (t) => {
    const d = pd(t);
    return baseSerialize(t, { wheel: d.wheel, m1: d.m1, m2: d.m2, l1: d.l1, l2: d.l2 });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    const t = pulley.create(ctx, s.data.wheel as Vec, { ...s.data, frozen: s.frozen });
    return applyBase(t, s);
  },
  hitTest(t, p): Hit | null {
    const d = pd(t);
    if (dist(p, d.wheel) < WHEEL_R + 8) return { thing: t, point: p, part: 'wheel' };
    for (let i = 0; i < 2; i++) {
      const b = t.bodies[i];
      if (Math.abs(p.x - b.position.x) < BLOCK / 2 + 4 && Math.abs(p.y - b.position.y) < BLOCK / 2 + 4)
        return { thing: t, point: p, body: b, part: `mass${i + 1}` };
    }
    return null;
  },
  moveTo(t, p, part) {
    if (part !== 'wheel') return;
    const d = pd(t);
    const dx = p.x - d.wheel.x;
    const dy = p.y - d.wheel.y;
    d.wheel = { ...p };
    for (const b of t.bodies) Body.setPosition(b, { x: b.position.x + dx, y: b.position.y + dy });
  },
  postStep(t, dt) {
    if (t.frozen) return;
    const d = pd(t);
    const T = solvePulley(t, dt);
    d.tension = d.tension * 0.7 + T * 0.3;
    // The wheel turns with the rope: L1 shrinking turns it anticlockwise (screen).
    const L1 = rope(t).L[0];
    d.phi += ((LAST_L1.get(t) ?? L1) - L1) / WHEEL_R;
    LAST_L1.set(t, L1);
  },
  draw(c, t, rc) {
    const d = pd(t);
    const st = structureOf(rc.theme);
    const lw = rc.theme.lineBoost ?? 1;
    const { p } = rope(t);
    const T = tangents(d.wheel);
    // Ropes.
    c.strokeStyle = '#d9b37a';
    c.lineWidth = 2.5 * lw;
    c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i < 2; i++) {
      c.moveTo(T[i].x, T[i].y);
      c.lineTo(p[i].x, p[i].y - BLOCK / 2);
    }
    c.moveTo(T[0].x, T[0].y);
    c.arc(d.wheel.x, d.wheel.y, WHEEL_R, Math.PI, 0);
    c.stroke();
    // Mount and wheel (spokes rotate with the rope).
    c.strokeStyle = withAlpha(st, 0.9);
    c.lineWidth = 3 * lw;
    c.beginPath();
    c.moveTo(d.wheel.x, d.wheel.y);
    c.lineTo(d.wheel.x, d.wheel.y - WHEEL_R - 24);
    c.stroke();
    drawAnchor(
      c,
      { x: d.wheel.x, y: d.wheel.y - WHEEL_R - 24 },
      rc.theme.structure ? withAlpha(st, 0.85) : undefined,
    );
    c.beginPath();
    c.arc(d.wheel.x, d.wheel.y, WHEEL_R - 2, 0, Math.PI * 2);
    c.fillStyle = withAlpha('#3a4256', 0.9);
    c.fill();
    c.lineWidth = 2 * lw;
    c.stroke();
    c.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = d.phi + (k * Math.PI) / 3;
      c.moveTo(d.wheel.x - Math.cos(a) * (WHEEL_R - 4), d.wheel.y - Math.sin(a) * (WHEEL_R - 4));
      c.lineTo(d.wheel.x + Math.cos(a) * (WHEEL_R - 4), d.wheel.y + Math.sin(a) * (WHEEL_R - 4));
    }
    c.stroke();
    // Blocks.
    const fs = Math.round(12 * (rc.bigText ? 1.35 : 1));
    for (let i = 0; i < 2; i++) {
      const b = t.bodies[i];
      const col = i === 0 ? '#ff8c69' : '#5ab0ff';
      const x = b.position.x - BLOCK / 2;
      const y = b.position.y - BLOCK / 2;
      const gr = c.createLinearGradient(x, y, x, y + BLOCK);
      gr.addColorStop(0, shade(col, 0.15));
      gr.addColorStop(1, shade(col, -0.2));
      c.fillStyle = gr;
      c.beginPath();
      c.roundRect(x, y, BLOCK, BLOCK, 4);
      c.fill();
      c.strokeStyle = t.frozen ? 'rgba(200,225,255,.85)' : 'rgba(0,0,0,.35)';
      c.setLineDash(t.frozen ? [6, 5] : []);
      c.lineWidth = 2;
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#fff';
      c.font = `600 ${fs}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(massStr(i === 0 ? d.m1 : d.m2), b.position.x, b.position.y);
    }
  },
  props: [
    { key: 'm1', label: 'Mass 1 (left)', unit: 'kg', kind: 'list', list: MASS_STEPS },
    { key: 'm2', label: 'Mass 2 (right)', unit: 'kg', kind: 'list', list: MASS_STEPS },
    { key: 'frozen', label: 'Hold', kind: 'toggle' },
  ],
  getProp(t, key) {
    if (key === 'frozen') return !!t.frozen;
    return pd(t)[key];
  },
  setProp(t, key, value, ctx) {
    const d = pd(t);
    if (key === 'm1' || key === 'm2') {
      const m = clamp(Number(value), 0.005, 100);
      d[key] = m;
      setMassKg(t.bodies[key === 'm1' ? 0 : 1], m);
    } else if (key === 'frozen') setFrozen(t, Boolean(value), ctx.world);
  },
  readout(t, rc) {
    const d = pd(t);
    const { a, T } = atwood(d.m1, d.m2, rc.g);
    const v = (Math.hypot(t.bodies[0].velocity.x, t.bodies[0].velocity.y) * 60) / 100;
    return [
      `m1 = ${massStr(d.m1)}  ·  m2 = ${massStr(d.m2)}`,
      `a = (m1 − m2)g/(m1 + m2) = ${rc.fmt(Math.abs(a), 'm/s²')}`,
      `T = 2m1m2g/(m1 + m2) = ${rc.fmt(T, 'N')}`,
      t.frozen ? 'held: ▶ Release to start' : `v = ${rc.fmt(v, 'm/s')}  ·  T now ${rc.fmt(d.tension, 'N')}`,
    ];
  },
  position: (t) => ({ ...pd(t).wheel }),
};

register(pulley);
