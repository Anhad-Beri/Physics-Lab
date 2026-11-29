import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp, dist } from '../core/math';
import { GROUND_Y, NEWTON, PX_PER_M, STAGE_W } from '../core/units';
import { plugin } from '../physics/world';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';
import { shade, structureOf, withAlpha } from '../render/draw';

const { Bodies, Body, Constraint } = Matter;

// ───────────────────────────── Conveyor ─────────────────────────────

const BELT_THICK = 20;

interface ConveyorData extends Record<string, unknown> {
  len: number;
  /** Belt speed (m/s, + = to the right). */
  v: number;
  mu: number;
}

const cvd = (t: Thing): ConveyorData => t.data as ConveyorData;
/** Belt pattern offset (px). Runtime. */
const BELT_OFF = new WeakMap<Thing, number>();

/** Belt speed in Matter units (px/step along the top surface's tangent). */
export const beltPxPerStep = (v: number) => (v * PX_PER_M) / 60;

function conveyorBody(at: Vec, d: ConveyorData): Matter.Body {
  const b = Bodies.rectangle(at.x, at.y, d.len, BELT_THICK, { isStatic: true, chamfer: { radius: 8 } });
  // isStatic forces friction 1 / restitution 0: LiveLab's Coulomb model does the friction.
  b.friction = 0;
  b.frictionStatic = 0;
  b.restitution = 0;
  plugin(b).mu = d.mu;
  plugin(b).beltSpeed = beltPxPerStep(d.v);
  return b;
}

const conveyor: EquipmentDef = {
  type: 'conveyor',
  label: 'Conveyor belt',
  icon: '🧱',
  category: 'mechanics',
  synonyms: ['belt', 'conveyor', 'treadmill', 'moving belt', 'conveyor belts'],
  hint: 'Friction drags things toward the belt speed.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const d: ConveyorData = {
      len: clamp(num(params.len, num(params.length, 5) * PX_PER_M), 100, 1400),
      v: clamp(num(params.v, num(params.speed, 2)), -8, 8),
      mu: clamp(num(params.mu, 0.6), 0.05, 1),
    };
    const t = makeThing(ctx, 'conveyor', 'Conveyor', d);
    const p = {
      x: clamp(at.x, d.len / 2 + 10, STAGE_W - d.len / 2 - 10),
      y: clamp(at.y, 40, GROUND_Y - BELT_THICK / 2 - 30),
    };
    t.bodies.push(conveyorBody(p, d));
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(conveyor.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    BELT_OFF.set(t, ((BELT_OFF.get(t) ?? 0) + cvd(t).v * dt * PX_PER_M) % 40);
  },
  moveTo(t, p) {
    const b = t.bodies[0];
    Body.setPosition(b, { x: p.x, y: Math.min(p.y, GROUND_Y - BELT_THICK / 2 - 30) });
  },
  draw(c, t, rc) {
    const d = cvd(t);
    const b = t.bodies[0];
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    const L = d.len;
    // Legs.
    c.strokeStyle = withAlpha(structureOf(rc.theme), 0.7);
    c.lineWidth = 3;
    c.beginPath();
    for (const x of [-L / 2 + 20, L / 2 - 20]) {
      c.moveTo(x, BELT_THICK / 2);
      c.lineTo(x, GROUND_Y - b.position.y);
    }
    c.stroke();
    // Belt.
    c.fillStyle = '#2a2f3a';
    c.beginPath();
    c.roundRect(-L / 2, -BELT_THICK / 2, L, BELT_THICK, BELT_THICK / 2);
    c.fill();
    c.strokeStyle = '#9aa4b2';
    c.lineWidth = 2;
    c.stroke();
    // Moving chevrons show direction and speed.
    c.save();
    c.beginPath();
    c.roundRect(-L / 2, -BELT_THICK / 2, L, BELT_THICK, BELT_THICK / 2);
    c.clip();
    c.strokeStyle = d.v === 0 ? '#555c6b' : rc.theme.accent;
    c.lineWidth = 2;
    const off = BELT_OFF.get(t) ?? 0;
    const s = d.v >= 0 ? 1 : -1;
    c.beginPath();
    for (let x = -L / 2 - 40 + off; x < L / 2 + 40; x += 40) {
      c.moveTo(x - 5 * s, -6);
      c.lineTo(x + 5 * s, 0);
      c.lineTo(x - 5 * s, 6);
    }
    c.stroke();
    c.restore();
    // End rollers.
    for (const x of [-L / 2 + BELT_THICK / 2, L / 2 - BELT_THICK / 2]) {
      c.beginPath();
      c.arc(x, 0, BELT_THICK / 2 - 3, 0, Math.PI * 2);
      c.fillStyle = '#9aa4b2';
      c.fill();
    }
    c.restore();
  },
  props: [
    { key: 'v', label: 'Belt speed', unit: 'm/s', kind: 'number', min: -8, max: 8, step: 0.5 },
    { key: 'mu', label: 'Friction μ', kind: 'number', min: 0.05, max: 1, step: 0.05 },
    { key: 'length', label: 'Length', unit: 'm', kind: 'number', min: 1, max: 14, step: 0.5 },
  ],
  getProp(t, key) {
    if (key === 'length') return cvd(t).len / PX_PER_M;
    return cvd(t)[key];
  },
  setProp(t, key, value, ctx) {
    const d = cvd(t);
    const b = t.bodies[0];
    if (key === 'v') {
      d.v = clamp(Number(value), -8, 8);
      plugin(b).beltSpeed = beltPxPerStep(d.v);
    } else if (key === 'mu') {
      d.mu = clamp(Number(value), 0.05, 1);
      plugin(b).mu = d.mu;
    } else if (key === 'length') {
      d.len = clamp(Number(value) * PX_PER_M, 100, 1400);
      const nb = conveyorBody(b.position, d);
      ctx.world.removeBody(b);
      t.bodies[0] = nb;
      ctx.world.addBody(nb, t);
    }
  },
  readout(t, rc) {
    const d = cvd(t);
    return [`belt v = ${rc.fmt(d.v, 'm/s')}  ·  μ = ${d.mu}`];
  },
};

// ───────────────────────────── Motor wheel ─────────────────────────────

const WHEEL_R = 50;

interface MotorData extends Record<string, unknown> {
  centre: Vec;
  mode: 'omega' | 'torque';
  /** Target angular speed (rad/s, + = clockwise on screen). */
  omega: number;
  /** Constant torque (N·m, + = clockwise). */
  torque: number;
  mass: number;
}

const md = (t: Thing): MotorData => t.data as MotorData;

/** Moment of inertia of the solid disc (kg·m²). */
export const discInertia = (m: number, rPx = WHEEL_R) => 0.5 * m * (rPx / PX_PER_M) ** 2;

const motor: EquipmentDef = {
  type: 'motor',
  label: 'Motor wheel',
  icon: '⚙️',
  category: 'mechanics',
  synonyms: ['motor', 'wheel', 'spinning wheel', 'flywheel', 'motor wheel', 'turntable'],
  hint: 'A driven disc: constant ω or constant torque. Things touching it get dragged along.',
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const d: MotorData = {
      centre: (params.centre as Vec | undefined) ?? {
        x: clamp(at.x, WHEEL_R + 10, STAGE_W - WHEEL_R - 10),
        y: clamp(at.y, WHEEL_R + 10, GROUND_Y - WHEEL_R - 10),
      },
      mode: params.mode === 'torque' ? 'torque' : 'omega',
      omega: clamp(num(params.omega, 2), -20, 20),
      torque: clamp(num(params.torque, 2), -50, 50),
      mass: clamp(num(params.mass, 5), 0.5, 100),
    };
    const t = makeThing(ctx, 'motor', 'Motor wheel', d);
    const b = Bodies.circle(d.centre.x, d.centre.y, WHEEL_R, { frictionAir: 0 }, 40);
    Body.setMass(b, d.mass);
    // Dynamic–dynamic contact: Matter's friction drags things touching the rim.
    b.friction = 0.9;
    b.frictionStatic = 1;
    b.restitution = 0.1;
    plugin(b).noSurfaceFriction = true;
    plugin(b).noRescue = true;
    t.bodies.push(b);
    t.constraints.push(
      Constraint.create({ pointA: { ...d.centre }, bodyB: b, length: 0, stiffness: 1, damping: 0 }),
    );
    return t;
  },
  serialize: (t) => {
    const d = md(t);
    return baseSerialize(t, {
      centre: d.centre,
      mode: d.mode,
      omega: d.omega,
      torque: d.torque,
      mass: d.mass,
    });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    const t = motor.create(ctx, s.data.centre as Vec, s.data);
    const out = applyBase(t, s);
    if (typeof s.angle === 'number') Body.setAngle(t.bodies[0], s.angle);
    return out;
  },
  step(t) {
    const d = md(t);
    const b = t.bodies[0];
    if (t.frozen || b.isStatic) return;
    // Pinned: no drift from the centre.
    Body.setPosition(b, d.centre);
    Body.setVelocity(b, { x: 0, y: 0 });
    if (d.mode === 'omega') Body.setAngularVelocity(b, d.omega / 60);
    else b.torque += d.torque * NEWTON * PX_PER_M;
  },
  hitTest(t, p): Hit | null {
    const d = md(t);
    return dist(p, d.centre) <= WHEEL_R + 4 ? { thing: t, point: p, part: 'centre' } : null;
  },
  moveTo(t, p) {
    const d = md(t);
    d.centre = { x: clamp(p.x, WHEEL_R, STAGE_W - WHEEL_R), y: clamp(p.y, WHEEL_R, GROUND_Y - WHEEL_R) };
    t.constraints[0].pointA = { ...d.centre };
    Body.setPosition(t.bodies[0], d.centre);
  },
  draw(c, t, rc) {
    const d = md(t);
    const b = t.bodies[0];
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    const gr = c.createRadialGradient(-12, -12, 4, 0, 0, WHEEL_R);
    gr.addColorStop(0, shade('#8a94a6', 0.25));
    gr.addColorStop(1, shade('#8a94a6', -0.3));
    c.fillStyle = gr;
    c.beginPath();
    c.arc(0, 0, WHEEL_R, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#2a2f3a';
    c.lineWidth = 5;
    c.stroke();
    // Spokes and a marker so the rotation reads.
    c.strokeStyle = 'rgba(0,0,0,.45)';
    c.lineWidth = 3;
    c.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a) * (WHEEL_R - 6), Math.sin(a) * (WHEEL_R - 6));
    }
    c.stroke();
    c.beginPath();
    c.arc(WHEEL_R - 14, 0, 5, 0, Math.PI * 2);
    c.fillStyle = rc.theme.accent;
    c.fill();
    c.restore();
    c.beginPath();
    c.arc(d.centre.x, d.centre.y, 7, 0, Math.PI * 2);
    c.fillStyle = structureOf(rc.theme);
    c.fill();
  },
  props: [
    {
      key: 'mode',
      label: 'Drive',
      kind: 'select',
      options: [
        { value: 'omega', label: 'Constant speed ω' },
        { value: 'torque', label: 'Constant torque τ' },
      ],
    },
    { key: 'omega', label: 'ω', unit: 'rad/s', kind: 'number', min: -20, max: 20, step: 0.5 },
    { key: 'torque', label: 'τ', unit: 'N·m', kind: 'number', min: -50, max: 50, step: 0.5 },
    { key: 'mass', label: 'Disc mass', unit: 'kg', kind: 'number', min: 0.5, max: 100, step: 0.5 },
    { key: 'frozen', label: 'Hold', kind: 'toggle' },
  ],
  getProp(t, key) {
    if (key === 'frozen') return !!t.frozen;
    return md(t)[key];
  },
  setProp(t, key, value) {
    const d = md(t);
    const b = t.bodies[0];
    if (key === 'mode') d.mode = value === 'torque' ? 'torque' : 'omega';
    else if (key === 'omega') d.omega = clamp(Number(value), -20, 20);
    else if (key === 'torque') d.torque = clamp(Number(value), -50, 50);
    else if (key === 'mass') {
      d.mass = clamp(Number(value), 0.5, 100);
      const I = b.inertia / b.mass;
      Body.setMass(b, d.mass);
      Body.setInertia(b, I * d.mass);
    } else if (key === 'frozen') {
      t.frozen = Boolean(value);
      if (t.frozen) Body.setAngularVelocity(b, 0);
    }
  },
  readout(t, rc) {
    const d = md(t);
    const b = t.bodies[0];
    const w = b.angularVelocity * 60;
    const I = discInertia(d.mass);
    const lines = [
      `ω = ${rc.fmt(w, 'rad/s')}  ·  rim v = ωr = ${rc.fmt(Math.abs(w) * (WHEEL_R / PX_PER_M), 'm/s')}`,
    ];
    if (d.mode === 'torque')
      lines.push(`τ = ${rc.fmt(d.torque, 'N·m')}  ·  α = τ/I = ${rc.fmt(d.torque / I, 'rad/s²')} (I = ½mr²)`);
    return lines;
  },
  position: (t) => ({ ...md(t).centre }),
  radius: () => WHEEL_R,
};

register(conveyor);
register(motor);
