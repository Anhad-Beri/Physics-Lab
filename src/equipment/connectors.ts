import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp, dist, rad } from '../core/math';
import { GROUND_Y, NEWTON, STAGE_W, STEP_MS } from '../core/units';
import { dragFraction } from '../physics/forces/air';
import { recordAfter } from '../physics/velocity';
import { plugin } from '../physics/world';
import { massStr } from '../core/format';
import {
  applyBase,
  applySurfaceProps,
  baseSerialize,
  circleBody,
  defaultHitTest,
  mainBody,
  makeThing,
  num,
  setMassKg,
} from './base';
import { energies, heightOf, speedOf } from './readouts';
import { register } from './registry';
import { MASS_STEPS } from './simple';
import { ballFill, drawAnchor, pathBody, structureOf, withAlpha, zigzag } from '../render/draw';

const { Bodies, Body, Constraint } = Matter;

// ───────────────────────────── Pendulum ─────────────────────────────

interface PendulumData extends Record<string, unknown> {
  anchor: Vec;
  /** Length (px). */
  L: number;
  mass: number;
  /** Start angle (degrees). */
  angle0: number;
  color: string;
}

const pd = (t: Thing): PendulumData => t.data as PendulumData;

export function pendulumPeriod(Lm: number, g: number): number {
  return g > 0 ? 2 * Math.PI * Math.sqrt(Lm / g) : Infinity;
}

function pendulumBob(t: Thing): Matter.Body {
  return t.bodies[0];
}

function placeBob(t: Thing): void {
  const d = pd(t);
  const a = rad(d.angle0);
  const b = pendulumBob(t);
  Body.setPosition(b, { x: d.anchor.x + d.L * Math.sin(a), y: d.anchor.y + d.L * Math.cos(a) });
  Body.setVelocity(b, { x: 0, y: 0 });
}

const pendulum: EquipmentDef = {
  type: 'pendulum',
  label: 'Pendulum',
  icon: '🕰️',
  category: 'mechanics',
  synonyms: ['pendulums', 'swing', 'bob'],
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const L = clamp(num(params.L, num(params.length, 2.2) * 100), 50, 600);
    const anchor = { x: clamp(at.x, 40, STAGE_W - 40), y: clamp(at.y, 30, Math.max(30, GROUND_Y - L - 40)) };
    const d: PendulumData = {
      anchor: (params.anchor as Vec | undefined) ?? anchor,
      L,
      mass: clamp(num(params.mass, 1), 0.005, 100),
      angle0: clamp(num(params.angle0, num(params.angle, 30)), -85, 85),
      color: typeof params.color === 'string' ? params.color : '#c792ff',
    };
    const t = makeThing(ctx, 'pendulum', 'Pendulum', d);
    const bob = circleBody(0, 0, 26);
    setMassKg(bob, d.mass);
    applySurfaceProps(bob, 0.3, 0.3);
    t.bodies.push(bob);
    placeBob(t);
    const rod = Constraint.create({
      pointA: { ...d.anchor },
      bodyB: bob,
      length: d.L,
      stiffness: 1,
      damping: 0,
    });
    t.constraints.push(rod);
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    const t = pendulum.create(ctx, pd({ data: s.data } as Thing).anchor, s.data);
    return applyBase(t, s);
  },
  hitTest(t, p): Hit | null {
    if (dist(p, pd(t).anchor) < 26) return { thing: t, point: p, part: 'anchor' };
    return defaultHitTest(t, p);
  },
  moveTo(t, p, part) {
    if (part !== 'anchor') return;
    pd(t).anchor = { ...p };
    t.constraints[0].pointA = { ...p };
  },
  draw(c, t, rc) {
    const d = pd(t);
    const b = pendulumBob(t);
    c.strokeStyle = withAlpha(structureOf(rc.theme), 0.9);
    c.lineWidth = 2 * (rc.theme.lineBoost ?? 1);
    c.beginPath();
    c.moveTo(d.anchor.x, d.anchor.y);
    c.lineTo(b.position.x, b.position.y);
    c.stroke();
    drawAnchor(c, d.anchor, rc.theme.structure ? withAlpha(rc.theme.structure, 0.85) : undefined);
    pathBody(c, b);
    c.fillStyle = ballFill(c, b.position.x, b.position.y, 26, d.color);
    c.fill();
    if (t.hover || t.frozen) {
      c.setLineDash([6, 5]);
      c.strokeStyle = t.hover ? 'rgba(124,240,197,.8)' : 'rgba(200,225,255,.85)';
      c.lineWidth = 2;
      c.stroke();
      c.setLineDash([]);
    }
    c.font = `600 ${Math.round(12 * (rc.bigText ? 1.35 : 1))}px system-ui, sans-serif`;
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(massStr(d.mass), b.position.x, b.position.y);
  },
  props: [
    { key: 'length', label: 'Length', unit: 'm', kind: 'number', min: 0.5, max: 6, step: 0.1 },
    { key: 'mass', label: 'Bob mass', unit: 'kg', kind: 'list', list: MASS_STEPS },
    { key: 'angle0', label: 'Start angle', unit: '°', kind: 'number', min: -85, max: 85, step: 5 },
    { key: 'color', label: 'Colour', kind: 'color' },
  ],
  getProp(t, key) {
    const d = pd(t);
    if (key === 'length') return d.L / 100;
    return d[key];
  },
  setProp(t, key, value) {
    const d = pd(t);
    if (key === 'length') {
      d.L = clamp(Number(value), 0.5, 6) * 100;
      t.constraints[0].length = d.L;
      placeBob(t);
    } else if (key === 'mass') {
      d.mass = clamp(Number(value), 0.005, 100);
      setMassKg(pendulumBob(t), d.mass);
    } else if (key === 'angle0') {
      d.angle0 = clamp(Number(value), -85, 85);
      placeBob(t);
    } else if (key === 'color') d.color = String(value);
  },
  readout(t, rc) {
    const d = pd(t);
    const b = pendulumBob(t);
    const e = energies(b, d.mass, rc.g);
    return [
      `L = ${rc.fmt(d.L / 100, 'm')}`,
      rc.g > 0 ? `T = 2π√(L/g) = ${rc.fmt(pendulumPeriod(d.L / 100, rc.g), 's')}` : 'T = ∞ (no gravity)',
      `v = ${rc.fmt(e.v, 'm/s')}`,
      `KE = ${rc.fmt(e.KE, 'J')}  ·  PE = ${rc.fmt(e.PE, 'J')}`,
    ];
  },
  position: (t) => ({ ...pendulumBob(t).position }),
  step(t) {
    pendulumPreStep(t);
  },
  postStep(t, _dt, ctx) {
    integratePendulum(t, ctx);
  },
  twoHand(t, g) {
    // Stretch: length × hand-distance ratio.
    const d = pd(t);
    d.L = clamp(Number(g.start.props.L) * g.scale, 50, 600);
    t.constraints[0].length = d.L;
    return `L = ${(d.L / 100).toFixed(2)} m`;
  },
};

/**
 * Pendulum motion (see DECISIONS 2026-11-29): Matter's position-based rod with warm-started constraint
 * impulses bleeds ~half the swing energy in 10 s. We integrate θ, ω ourselves (symplectic Euler, energy
 * bounded) and pose the bob, unless something else acted on it this step (a collision, a grab, an
 * edit): then Matter's result is accepted and we resync from it.
 */
interface PendState {
  theta: number;
  /** rad per step. */
  omega: number;
  /** Where we left the bob (to notice external moves). */
  x: number;
  y: number;
}
const PEND = new WeakMap<Thing, PendState>();

function syncPendulum(t: Thing, b: Matter.Body): PendState {
  const d = pd(t);
  const p = b.position;
  const dx = p.x - d.anchor.x;
  const dy = p.y - d.anchor.y;
  const theta = Math.atan2(dx, dy);
  const tan = { x: Math.cos(theta), y: -Math.sin(theta) };
  const omega = (b.velocity.x * tan.x + b.velocity.y * tan.y) / d.L;
  return { theta, omega, x: b.position.x, y: b.position.y };
}

/** Moved by something other than us since the last step (grab, prop edit)? Then resync after this step. */
function pendulumPreStep(t: Thing): void {
  const s = PEND.get(t);
  if (!s) return;
  const b = pendulumBob(t);
  if (Math.abs(b.position.x - s.x) > 1e-6 || Math.abs(b.position.y - s.y) > 1e-6) PEND.delete(t);
}

function integratePendulum(t: Thing, ctx: EquipCtx): void {
  const b = pendulumBob(t);
  if (b.isStatic || t.frozen || t.hover) {
    PEND.delete(t);
    return;
  }
  const d = pd(t);
  const prev = PEND.get(t);
  const touched = ctx.world.touching?.(b) ?? false;
  // Anchor or length changed under us? (External moves of the bob are caught in pendulumPreStep.)
  const moved = !prev || Math.abs(Math.hypot(prev.x - d.anchor.x, prev.y - d.anchor.y) - d.L) > 0.5;
  if (touched || moved || !prev) {
    PEND.set(t, syncPendulum(t, b));
    return;
  }
  const eng = ctx.world.engine;
  const gs = eng.gravity.y * eng.gravity.scale * STEP_MS * STEP_MS; // px/step²
  const gxs = eng.gravity.x * eng.gravity.scale * STEP_MS * STEP_MS;
  let { theta, omega } = prev;
  // Tangential gravity: g·t̂ with t̂ = (cosθ, −sinθ).
  omega += (gxs * Math.cos(theta) - gs * Math.sin(theta)) / d.L;
  if (ctx.world.air) {
    const s = Math.abs(omega) * d.L;
    omega *= 1 - dragFraction(plugin(b).dragWidth ?? 52, s, b.mass);
  }
  theta += omega;
  const p = { x: d.anchor.x + d.L * Math.sin(theta), y: d.anchor.y + d.L * Math.cos(theta) };
  const chord = { x: p.x - prev.x, y: p.y - prev.y };
  Body.setPosition(b, p);
  Body.setVelocity(b, chord);
  recordAfter(b);
  PEND.set(t, { theta, omega, x: p.x, y: p.y });
}

// ───────────────────────────── Spring ─────────────────────────────

interface SpringData extends Record<string, unknown> {
  anchor: Vec;
  k: number;
  mass: number;
  /** Rest length (px), anchor → top of the block. */
  rest: number;
  color: string;
}

const sd = (t: Thing): SpringData => t.data as SpringData;
const BLOCK_W = 70;
const BLOCK_H = 50;

export function springPeriod(m: number, k: number): number {
  return 2 * Math.PI * Math.sqrt(m / k);
}

/** Top-centre attach point of the spring block. */
function springTop(b: Matter.Body): Vec {
  return { x: b.position.x, y: b.position.y - BLOCK_H / 2 };
}

/** Current length (px) and extension (m) of a spring thing. */
export function springState(t: Thing): { len: number; ext: number; dir: Vec } {
  const d = sd(t);
  const b = mainBody(t)!;
  const top = springTop(b);
  const dx = top.x - d.anchor.x;
  const dy = top.y - d.anchor.y;
  const len = Math.hypot(dx, dy) || 1e-6;
  return { len, ext: (len - d.rest) / 100, dir: { x: dx / len, y: dy / len } };
}

const K_STEPS = [5, 10, 20, 40, 80, 150, 300];

const spring: EquipmentDef = {
  type: 'spring',
  label: 'Spring',
  icon: '🌀',
  category: 'mechanics',
  synonyms: ['springs', 'mass on a spring', 'oscillator', 'hooke'],
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const rest = clamp(num(params.rest, 120), 30, 500);
    const anchor = (params.anchor as Vec | undefined) ?? {
      x: clamp(at.x, 60, STAGE_W - 60),
      y: clamp(at.y, 30, Math.max(30, GROUND_Y - 360)),
    };
    const d: SpringData = {
      anchor,
      k: clamp(num(params.k, 20), 1, 1000),
      mass: clamp(num(params.mass, 1), 0.005, 100),
      rest,
      color: typeof params.color === 'string' ? params.color : '#7fa8ff',
    };
    const t = makeThing(ctx, 'spring', 'Spring', d);
    // Start at the static equilibrium (rest + mg/k) unless told otherwise.
    const eq = (d.mass * 9.81) / d.k;
    const start = num(params.stretch, eq) * 100;
    const blk = Bodies.rectangle(anchor.x, anchor.y + rest + start + BLOCK_H / 2, BLOCK_W, BLOCK_H, {
      frictionAir: 0,
      chamfer: { radius: 4 },
    });
    setMassKg(blk, d.mass);
    Body.setInertia(blk, Infinity);
    applySurfaceProps(blk, 0.1, 0.3);
    t.bodies.push(blk);
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    const t = spring.create(ctx, sd({ data: s.data } as Thing).anchor, s.data);
    return applyBase(t, s);
  },
  hitTest(t, p): Hit | null {
    if (dist(p, sd(t).anchor) < 26) return { thing: t, point: p, part: 'anchor' };
    return defaultHitTest(t, p);
  },
  moveTo(t, p, part) {
    if (part === 'anchor') sd(t).anchor = { ...p };
  },
  /** Hooke force F = −k·Δx along the spring axis: Matter force = k·Δx_px·1e-6. */
  step(t) {
    const b = mainBody(t)!;
    if (b.isStatic) return;
    const d = sd(t);
    const { len, dir } = springState(t);
    const fN = d.k * ((len - d.rest) / 100); // newtons
    Body.applyForce(b, springTop(b), { x: -fN * NEWTON * dir.x, y: -fN * NEWTON * dir.y });
  },
  draw(c, t, rc) {
    const d = sd(t);
    const b = mainBody(t)!;
    c.strokeStyle = '#9fe3ff';
    c.lineWidth = 2.5;
    c.lineJoin = 'round';
    zigzag(c, d.anchor, springTop(b), 12, 13);
    drawAnchor(c, d.anchor, rc.theme.structure ? withAlpha(rc.theme.structure, 0.85) : undefined);
    pathBody(c, b);
    const g = c.createLinearGradient(0, b.bounds.min.y, 0, b.bounds.max.y);
    g.addColorStop(0, d.color);
    g.addColorStop(1, '#3d5fb8');
    c.fillStyle = g;
    c.fill();
    if (t.hover || t.frozen) {
      c.setLineDash([6, 5]);
      c.strokeStyle = t.hover ? 'rgba(124,240,197,.8)' : 'rgba(200,225,255,.85)';
      c.lineWidth = 2;
      c.stroke();
      c.setLineDash([]);
    }
    c.font = `700 ${Math.round(13 * (rc.bigText ? 1.35 : 1))}px system-ui, sans-serif`;
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(massStr(d.mass), b.position.x, b.position.y);
  },
  props: [
    { key: 'k', label: 'Stiffness k', unit: 'N/m', kind: 'list', list: K_STEPS, min: 5, max: 300 },
    { key: 'mass', label: 'Mass', unit: 'kg', kind: 'list', list: MASS_STEPS },
    { key: 'restLength', label: 'Rest length', unit: 'm', kind: 'number', min: 0.3, max: 5, step: 0.1 },
    { key: 'color', label: 'Colour', kind: 'color' },
  ],
  getProp(t, key) {
    const d = sd(t);
    if (key === 'restLength') return d.rest / 100;
    return d[key];
  },
  setProp(t, key, value) {
    const d = sd(t);
    if (key === 'k') d.k = clamp(Number(value), 1, 1000);
    else if (key === 'mass') {
      d.mass = clamp(Number(value), 0.005, 100);
      setMassKg(mainBody(t)!, d.mass);
      Body.setInertia(mainBody(t)!, Infinity);
    } else if (key === 'restLength') d.rest = clamp(Number(value), 0.3, 5) * 100;
    else if (key === 'color') d.color = String(value);
  },
  readout(t, rc) {
    const d = sd(t);
    const { ext } = springState(t);
    const b = mainBody(t)!;
    return [
      `k = ${d.k} N/m  ·  m = ${massStr(d.mass)}`,
      `T = 2π√(m/k) = ${rc.fmt(springPeriod(d.mass, d.k), 's')}`,
      `extension = ${rc.fmt(ext, 'm')}`,
      `PEₛ = ½kx² = ${rc.fmt(0.5 * d.k * ext * ext, 'J')}`,
      `v = ${rc.fmt(speedOf(b), 'm/s')}  ·  h = ${rc.fmt(heightOf(b), 'm')}`,
    ];
  },
  twoHand(t, g) {
    const d = sd(t);
    d.rest = clamp(Number(g.start.props.rest) * g.scale, 30, 500);
    return `rest = ${(d.rest / 100).toFixed(2)} m`;
  },
};

register(pendulum);
register(spring);

export const CONNECTOR_DEFS = [pendulum, spring];
