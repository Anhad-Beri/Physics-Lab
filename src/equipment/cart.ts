import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, SerializedThing, Thing } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, NEWTON, PX_PER_M, STAGE_W } from '../core/units';
import { massStr } from '../core/format';
import {
  applyBase,
  applySurfaceProps,
  baseSerialize,
  defaultHitTest,
  makeThing,
  num,
  setFrozen,
  setMassKg,
} from './base';
import { register } from './registry';
import { MASS_STEPS } from './simple';
import { shade } from '../render/draw';

const { Bodies, Body } = Matter;

const W = 110;
const H = 30;
const WHEEL = 11;
/** Low rolling friction (spec 01 §5.4). */
export const CART_MU = 0.01;
/** Window for the measured acceleration (s). */
const A_WINDOW = 0.25;

interface CartData extends Record<string, unknown> {
  mass: number;
  /** Thruster force (N); 0 = no thruster. */
  F: number;
  /** +1 pushes right, −1 left. */
  dir: 1 | -1;
  color: string;
}

const cd = (t: Thing): CartData => t.data as CartData;
/** Velocity samples (sim time, m/s along the cart) for the measured acceleration. Runtime. */
const SAMPLES = new WeakMap<Thing, { t: number; v: number }[]>();
/** Wheel angle (rad). Runtime. */
const WHEEL_ANGLE = new WeakMap<Thing, number>();

const body = (t: Thing) => t.bodies[0];
const along = (b: Matter.Body) => ({ x: Math.cos(b.angle), y: Math.sin(b.angle) });

/** Measured acceleration along the cart (m/s²) over the last quarter second, or null. */
export function measuredAccel(t: Thing): number | null {
  const s = SAMPLES.get(t);
  if (!s || s.length < 2) return null;
  const a = s[0];
  const b = s[s.length - 1];
  return b.t - a.t > A_WINDOW * 0.8 ? (b.v - a.v) / (b.t - a.t) : null;
}

const cart: EquipmentDef = {
  type: 'cart',
  label: 'Cart + thruster',
  icon: '🛒',
  category: 'mechanics',
  synonyms: ['trolley', 'dynamics cart', 'cart with fan', 'fan cart', 'thruster', 'rocket cart', 'carts'],
  hint: 'A low-friction cart. Set the thruster force F, then ▶ Release: compare a with F/m.',
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const d: CartData = {
      mass: clamp(num(params.mass, 1), 0.05, 100),
      F: clamp(num(params.F, num(params.force, 5)), 0, 20),
      dir: params.dir === -1 ? -1 : 1,
      color: typeof params.color === 'string' ? params.color : '#5ab0ff',
    };
    const t = makeThing(ctx, 'cart', 'Cart', d);
    const x = clamp(at.x, W, STAGE_W - W);
    const y = Math.min(at.y, GROUND_Y - H / 2 - WHEEL * 1.4);
    const b = Bodies.rectangle(x, y, W, H, { chamfer: { radius: 4 } });
    setMassKg(b, d.mass);
    applySurfaceProps(b, 0.1, CART_MU);
    t.bodies.push(b);
    // Starts held: set F and m, then ▶ Release.
    if (params.frozen !== false) setFrozen(t, true);
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(cart.create(ctx, { x: s.x, y: s.y }, { ...s.data, frozen: s.frozen === true }), s);
  },
  step(t, _dt, ctx) {
    const b = body(t);
    if (t.frozen || b.isStatic) {
      SAMPLES.delete(t);
      return;
    }
    const d = cd(t);
    const u = along(b);
    if (d.F > 0) {
      const f = d.F * NEWTON * d.dir;
      Body.applyForce(b, b.position, { x: u.x * f, y: u.y * f });
    }
    const v = ((b.velocity.x * u.x + b.velocity.y * u.y) * 60) / PX_PER_M;
    const s = SAMPLES.get(t) ?? [];
    s.push({ t: ctx.simTime, v });
    while (s.length > 2 && ctx.simTime - s[0].t > A_WINDOW) s.shift();
    SAMPLES.set(t, s);
    WHEEL_ANGLE.set(t, (WHEEL_ANGLE.get(t) ?? 0) + (b.velocity.x * u.x + b.velocity.y * u.y) / WHEEL);
  },
  hitTest: defaultHitTest,
  draw(c, t, rc) {
    const d = cd(t);
    const b = body(t);
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    // Wheels (turn with the distance travelled).
    const wa = WHEEL_ANGLE.get(t) ?? 0;
    for (const wx of [-W / 2 + 22, W / 2 - 22]) {
      c.beginPath();
      c.arc(wx, H / 2 + WHEEL * 0.4, WHEEL, 0, Math.PI * 2);
      c.fillStyle = '#2a2f3a';
      c.fill();
      c.strokeStyle = '#9aa4b2';
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.moveTo(wx, H / 2 + WHEEL * 0.4);
      c.lineTo(wx + Math.cos(wa) * WHEEL * 0.8, H / 2 + WHEEL * 0.4 + Math.sin(wa) * WHEEL * 0.8);
      c.stroke();
    }
    // Body.
    const gr = c.createLinearGradient(0, -H / 2, 0, H / 2);
    gr.addColorStop(0, shade(d.color, 0.2));
    gr.addColorStop(1, shade(d.color, -0.25));
    c.fillStyle = gr;
    c.beginPath();
    c.roundRect(-W / 2, -H / 2, W, H, 4);
    c.fill();
    c.strokeStyle = t.frozen ? 'rgba(200,225,255,.85)' : 'rgba(0,0,0,.35)';
    c.setLineDash(t.frozen ? [6, 5] : []);
    c.lineWidth = 2;
    c.stroke();
    c.setLineDash([]);
    // Thruster (fan box at the back) with an F arrow while it pushes.
    if (d.F > 0) {
      const back = (-d.dir * W) / 2;
      c.fillStyle = '#3a4256';
      c.fillRect(back - (d.dir > 0 ? 18 : 0), -H / 2 - 16, 18, 22);
      if (!t.frozen) {
        c.strokeStyle = rc.theme.accent;
        c.fillStyle = rc.theme.accent;
        c.lineWidth = 3;
        const len = 20 + d.F * 3;
        const y0 = -H / 2 - 28;
        c.beginPath();
        c.moveTo(0, y0);
        c.lineTo(d.dir * len, y0);
        c.stroke();
        c.beginPath();
        c.moveTo(d.dir * (len + 8), y0);
        c.lineTo(d.dir * len, y0 - 5);
        c.lineTo(d.dir * len, y0 + 5);
        c.fill();
      }
    }
    c.fillStyle = '#fff';
    c.font = `600 ${Math.round(12 * (rc.bigText ? 1.35 : 1))}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(massStr(d.mass), 0, 0);
    c.restore();
  },
  props: [
    { key: 'mass', label: 'Mass', unit: 'kg', kind: 'list', list: MASS_STEPS },
    { key: 'F', label: 'Thruster force F', unit: 'N', kind: 'number', min: 0, max: 20, step: 0.5 },
    {
      key: 'dir',
      label: 'Thrust direction',
      kind: 'select',
      options: [
        { value: '1', label: 'Right →' },
        { value: '-1', label: '← Left' },
      ],
    },
    { key: 'frozen', label: 'Hold', kind: 'toggle' },
  ],
  getProp(t, key) {
    if (key === 'frozen') return !!t.frozen;
    if (key === 'dir') return String(cd(t).dir);
    return cd(t)[key];
  },
  setProp(t, key, value, ctx) {
    const d = cd(t);
    if (key === 'mass') {
      d.mass = clamp(Number(value), 0.05, 100);
      setMassKg(body(t), d.mass);
    } else if (key === 'F') d.F = clamp(Number(value), 0, 20);
    else if (key === 'dir') d.dir = Number(value) < 0 ? -1 : 1;
    else if (key === 'frozen') setFrozen(t, Boolean(value), ctx.world);
  },
  readout(t, rc) {
    const d = cd(t);
    const a = measuredAccel(t);
    return [
      `F = ${rc.fmt(d.F, 'N')}  ·  m = ${massStr(d.mass)}`,
      `predicted a = F/m = ${rc.fmt(d.F / d.mass, 'm/s²')}`,
      // Friction is small but real: say so when it matters (> 2 % of F).
      ...(CART_MU * d.mass * rc.g > 0.02 * d.F && d.F > 0
        ? [
            `with friction μ = ${CART_MU}: (F − μmg)/m = ${rc.fmt(Math.max(0, d.F - CART_MU * d.mass * rc.g) / d.mass, 'm/s²')}`,
          ]
        : []),
      t.frozen
        ? 'held: ▶ Release to start'
        : `measured a = ${a === null ? '…' : rc.fmt(Math.abs(a), 'm/s²')}`,
    ];
  },
};

register(cart);
