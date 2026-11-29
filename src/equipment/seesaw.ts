import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import { massStr } from '../core/format';
import {
  applyBase,
  applySurfaceProps,
  baseSerialize,
  makeThing,
  mainBody,
  num,
  setFrozen,
  setMassKg,
} from './base';
import { register } from './registry';
import { shade, structureOf, withAlpha } from '../render/draw';

const { Bodies, Body, Constraint } = Matter;

/** Plank thickness and fulcrum height (px). */
const THICK = 14;
const FULCRUM_H = 60;
/** Mass used by the balance hint (kg). */
export const HINT_MASS = 1;

interface SeesawData extends Record<string, unknown> {
  /** Pivot point (world px, top of the fulcrum). */
  pivot: Vec;
  /** Plank length (px). */
  len: number;
  /** Fulcrum position along the plank, from its centre (px, + = right). */
  offset: number;
  /** Plank mass (kg). */
  mass: number;
  hint: boolean;
}

export interface TorqueRow {
  id: string;
  name: string;
  m: number;
  /** Lever arm (m, + = right of the pivot). */
  d: number;
  /** Torque (N·m, + = clockwise on screen: right side goes down). */
  tau: number;
}

const sd = (t: Thing): SeesawData => t.data as SeesawData;
/** Things resting on each seesaw after the last step (runtime). */
const ROWS = new WeakMap<Thing, TorqueRow[]>();

const plank = (t: Thing) => t.bodies[0];

/** Plank centre for a pivot, fulcrum offset and angle. */
function centreFor(pivot: Vec, offset: number, angle: number): Vec {
  // The pivot sits on the plank's underside at `offset` from the centre.
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: pivot.x - offset * c + (THICK / 2) * s, y: pivot.y - offset * s - (THICK / 2) * c };
}

function pin(t: Thing): Matter.Constraint {
  const d = sd(t);
  return Constraint.create({
    pointA: { ...d.pivot },
    bodyB: plank(t),
    pointB: { x: d.offset, y: THICK / 2 },
    length: 0,
    stiffness: 1,
    damping: 0,
  });
}

function rebuildPin(t: Thing, ctx?: EquipCtx): void {
  for (const c of t.constraints) ctx?.world.removeConstraint(c);
  t.constraints = [pin(t)];
  if (ctx) ctx.world.addConstraint(t.constraints[0]);
}

/** Torques of the things touching the plank (m·g·d about the pivot; the plank's own weight too). */
export function torques(t: Thing, ctx: EquipCtx, g: number): TorqueRow[] {
  const d = sd(t);
  const p = plank(t);
  const rows: TorqueRow[] = [];
  const seen = new Set<string>();
  for (const pair of ctx.world.engine.pairs.list) {
    if (!pair.isActive) continue;
    const a = pair.bodyA.parent;
    const b = pair.bodyB.parent;
    const other = a === p ? b : b === p ? a : null;
    if (!other || other.isStatic) continue;
    const th = ctx.world.thingOf(other);
    if (!th || th === t || seen.has(th.id)) continue;
    seen.add(th.id);
    const m = other.mass;
    const arm = (other.position.x - d.pivot.x) / PX_PER_M;
    rows.push({ id: th.id, name: th.name, m, d: arm, tau: m * g * arm });
  }
  // The plank's own weight acts at its centre.
  const arm = (p.position.x - d.pivot.x) / PX_PER_M;
  if (Math.abs(arm) > 0.05) rows.push({ id: t.id, name: 'Plank', m: d.mass, d: arm, tau: d.mass * g * arm });
  return rows;
}

/** Where a mass m (kg) must sit to balance the given rows (m from the pivot; null if impossible). */
export function balanceAt(rows: TorqueRow[], m: number, g: number, halfReach: number): number | null {
  const sum = rows.reduce((s, r) => s + r.tau, 0);
  if (Math.abs(sum) < 1e-6) return null;
  const x = -sum / (m * g);
  return Math.abs(x) <= halfReach ? x : null;
}

const seesaw: EquipmentDef = {
  type: 'seesaw',
  label: 'Seesaw / lever',
  icon: '⚖️',
  category: 'mechanics',
  synonyms: ['lever', 'see-saw', 'see saw', 'teeter totter', 'balance', 'plank on a pivot'],
  hint: 'Put things on the plank: the readout lists each torque m·g·d.',
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const len = clamp(num(params.len, num(params.length, 4) * PX_PER_M), 100, 1000);
    const offset = clamp(num(params.offset, num(params.fulcrum, 0) * PX_PER_M), -len / 2 + 20, len / 2 - 20);
    const pivot = (params.pivot as Vec | undefined) ?? {
      x: clamp(at.x, len / 2 + 20, STAGE_W - len / 2 - 20),
      y: GROUND_Y - FULCRUM_H,
    };
    const d: SeesawData = {
      pivot: { ...pivot },
      len,
      offset,
      mass: clamp(num(params.mass, 2), 0.1, 50),
      hint: params.hint === true,
    };
    const t = makeThing(ctx, 'seesaw', 'Seesaw', d);
    const c = centreFor(d.pivot, offset, 0);
    const b = Bodies.rectangle(c.x, c.y, len, THICK, { chamfer: { radius: 3 } });
    setMassKg(b, d.mass);
    applySurfaceProps(b, 0.1, 0.6);
    t.bodies.push(b);
    t.constraints.push(pin(t));
    if (params.frozen === true) setFrozen(t, true);
    return t;
  },
  serialize: (t) => {
    const d = sd(t);
    return baseSerialize(t, { pivot: d.pivot, len: d.len, offset: d.offset, mass: d.mass, hint: d.hint });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    const t = seesaw.create(ctx, s.data.pivot as Vec, { ...s.data, frozen: s.frozen });
    const b = plank(t);
    if (s.angle) {
      const d = sd(t);
      Body.setAngle(b, s.angle);
      Body.setPosition(b, centreFor(d.pivot, d.offset, s.angle));
    }
    return applyBase(t, s);
  },
  step(t, _dt, ctx) {
    ROWS.set(t, torques(t, ctx, ctx.world.g));
  },
  hitTest(t, p): Hit | null {
    const d = sd(t);
    if (Math.abs(p.x - d.pivot.x) < 30 && p.y > d.pivot.y - 4 && p.y < d.pivot.y + FULCRUM_H)
      return { thing: t, point: p, part: 'fulcrum' };
    const b = plank(t);
    // A thin plank: be generous (±6 px) so it is easy to grab.
    const hit = [0, 6, -6].some((dy) => Matter.Query.point([b], { x: p.x, y: p.y + dy }).length > 0);
    return hit ? { thing: t, point: p, body: b } : null;
  },
  moveTo(t, p, part) {
    if (part !== 'fulcrum') return;
    const d = sd(t);
    d.pivot = { x: clamp(p.x, 40, STAGE_W - 40), y: d.pivot.y };
    const b = plank(t);
    Body.setPosition(b, centreFor(d.pivot, d.offset, b.angle));
    t.constraints[0].pointA = { ...d.pivot };
  },
  draw(c, t, rc) {
    const d = sd(t);
    const b = plank(t);
    const st = structureOf(rc.theme);
    // Fulcrum.
    c.beginPath();
    c.moveTo(d.pivot.x, d.pivot.y);
    c.lineTo(d.pivot.x - 30, GROUND_Y);
    c.lineTo(d.pivot.x + 30, GROUND_Y);
    c.closePath();
    c.fillStyle = withAlpha(st, 0.35);
    c.fill();
    c.strokeStyle = withAlpha(st, 0.9);
    c.lineWidth = 2 * (rc.theme.lineBoost ?? 1);
    c.stroke();
    // Plank (wood).
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    const gr = c.createLinearGradient(0, -THICK / 2, 0, THICK / 2);
    gr.addColorStop(0, shade('#c58b4c', 0.15));
    gr.addColorStop(1, shade('#c58b4c', -0.25));
    c.fillStyle = gr;
    c.beginPath();
    c.roundRect(-d.len / 2, -THICK / 2, d.len, THICK, 3);
    c.fill();
    c.strokeStyle = t.frozen ? 'rgba(200,225,255,.85)' : 'rgba(0,0,0,.35)';
    c.setLineDash(t.frozen ? [6, 5] : []);
    c.lineWidth = 2;
    c.stroke();
    c.setLineDash([]);
    // 0.5 m ticks from the pivot.
    c.strokeStyle = 'rgba(0,0,0,.35)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = d.offset - 50 * Math.floor((d.len / 2 + d.offset) / 50); x <= d.len / 2; x += 50) {
      if (x < -d.len / 2) continue;
      c.moveTo(x, -THICK / 2);
      c.lineTo(x, -THICK / 2 + (Math.round((x - d.offset) / 50) % 2 ? 4 : 8));
    }
    c.stroke();
    // Balance hint: where a 1 kg mass would balance it.
    if (d.hint) {
      const rows = ROWS.get(t) ?? [];
      const x = balanceAt(rows, HINT_MASS, rc.g, d.len / 2 / PX_PER_M);
      const fs = Math.round(12 * (rc.bigText ? 1.35 : 1));
      c.font = `600 ${fs}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'bottom';
      if (x !== null) {
        const px = d.offset + (x * PX_PER_M) / Math.cos(b.angle || 0);
        c.setLineDash([5, 4]);
        c.strokeStyle = rc.theme.accent;
        c.lineWidth = 2;
        c.strokeRect(px - 18, -THICK / 2 - 36, 36, 36);
        c.setLineDash([]);
        c.fillStyle = rc.theme.accent;
        c.fillText(`${massStr(HINT_MASS)} here balances`, px, -THICK / 2 - 42);
      } else {
        c.fillStyle = rc.theme.accent;
        c.fillText(
          rows.length ? 'Balanced (Στ = 0)' : 'Put something on the plank',
          d.offset,
          -THICK / 2 - 12,
        );
      }
    }
    c.restore();
  },
  props: [
    { key: 'length', label: 'Plank length', unit: 'm', kind: 'number', min: 1, max: 10, step: 0.5 },
    { key: 'fulcrum', label: 'Fulcrum from centre', unit: 'm', kind: 'number', min: -4, max: 4, step: 0.1 },
    { key: 'mass', label: 'Plank mass', unit: 'kg', kind: 'number', min: 0.1, max: 50, step: 0.5 },
    { key: 'hint', label: 'Balance hint', kind: 'toggle' },
    { key: 'frozen', label: 'Hold level', kind: 'toggle' },
  ],
  getProp(t, key) {
    const d = sd(t);
    if (key === 'length') return d.len / PX_PER_M;
    if (key === 'fulcrum') return d.offset / PX_PER_M;
    if (key === 'frozen') return !!t.frozen;
    return d[key];
  },
  setProp(t, key, value, ctx) {
    const d = sd(t);
    const b = plank(t);
    if (key === 'length' || key === 'fulcrum') {
      if (key === 'length') d.len = clamp(Number(value), 1, 10) * PX_PER_M;
      else d.offset = Number(value) * PX_PER_M;
      d.offset = clamp(d.offset, -d.len / 2 + 20, d.len / 2 - 20);
      // Rebuild the plank level at the new geometry.
      const frozen = !!t.frozen;
      const c = centreFor(d.pivot, d.offset, 0);
      const nb = Bodies.rectangle(c.x, c.y, d.len, THICK, { chamfer: { radius: 3 } });
      setMassKg(nb, d.mass);
      applySurfaceProps(nb, 0.1, 0.6);
      ctx.world.removeBody(b);
      t.bodies[0] = nb;
      t.frozen = false;
      ctx.world.addBody(nb, t);
      rebuildPin(t, ctx);
      if (frozen) setFrozen(t, true, ctx.world);
    } else if (key === 'mass') {
      d.mass = clamp(Number(value), 0.1, 50);
      setMassKg(b, d.mass);
    } else if (key === 'hint') d.hint = Boolean(value);
    else if (key === 'frozen') {
      if (value) {
        Body.setAngle(b, 0);
        Body.setPosition(b, centreFor(d.pivot, d.offset, 0));
      }
      setFrozen(t, Boolean(value), ctx.world);
    }
  },
  readout(t, rc) {
    const rows = ROWS.get(t) ?? [];
    const sum = rows.reduce((s, r) => s + r.tau, 0);
    const lines = [
      `Στ = ${rc.fmt(sum, 'N·m')}${Math.abs(sum) < 0.05 ? ' (balanced)' : sum > 0 ? ' ↻' : ' ↺'}`,
    ];
    for (const r of rows.slice(0, 5))
      lines.push(`${r.name}: ${massStr(r.m)} × g × ${rc.fmt(r.d, 'm')} = ${rc.fmt(r.tau, 'N·m')}`);
    return lines;
  },
  position: (t) => ({ ...(mainBody(t)?.position ?? sd(t).pivot) }),
};

register(seesaw);
