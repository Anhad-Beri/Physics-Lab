import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, NEWTON, PX_PER_M, STAGE_W } from '../core/units';
import {
  arrowsAlong,
  contourSegments,
  coulomb,
  fieldLines,
  potentialAt,
  type FieldLine,
  type Source,
} from '../physics/fields';
import {
  applyBase,
  applySurfaceProps,
  baseSerialize,
  circleBody,
  defaultHitTest,
  makeThing,
  num,
  setFrozen,
  setMassKg,
} from './base';
import { register } from './registry';

const { Body } = Matter;

const R = 18;
/** Applied force = physical force × this (labelled "scaled for visibility"). */
export const CHARGE_FORCE_SCALE = 20;
/** Per-pair cap on the applied force (N) so touching charges stay calm. */
const F_CAP = 30;
/** 16 field lines per display unit of charge (5 μC). */
const LINES_PER_UC = 16 / 5;
const EQ_CELL = 20;
/** Equipotential levels (V). */
const EQ_LEVELS = [5e3, 1e4, 2e4, 4e4, 8e4, 1.6e5].flatMap((v) => [v, -v]);

interface ChargeData extends Record<string, unknown> {
  /** Charge (μC, display units −10…+10). */
  q: number;
  mass: number;
  lines: boolean;
  equipotentials: boolean;
}

const cd = (t: Thing): ChargeData => t.data as ChargeData;
const PEERS = new WeakMap<Thing, Thing[]>();
/** Physical net Coulomb force on each charge (N). */
const FORCE = new WeakMap<Thing, Vec>();
const CACHE = new WeakMap<
  Thing,
  { key: string; lines: FieldLine[]; eq: { level: number; seg: [Vec, Vec][] }[] }
>();

const peersOf = (t: Thing) => PEERS.get(t) ?? [t];
export const sourceOf = (t: Thing): Source => ({ p: { ...t.bodies[0].position }, q: cd(t).q });

/** Physical Coulomb force (N) on charge a from charge b (vector, stage axes). */
export function coulombVec(a: Thing, b: Thing): Vec {
  const pa = a.bodies[0].position;
  const pb = b.bodies[0].position;
  const dx = (pa.x - pb.x) / PX_PER_M;
  const dy = (pa.y - pb.y) / PX_PER_M;
  const r = Math.max(1e-3, Math.hypot(dx, dy));
  const F = coulomb(cd(a).q, cd(b).q, r);
  return { x: (F * dx) / r, y: (F * dy) / r };
}

/** Field lines and equipotentials for the whole set of charges (computed by the first charge). */
function overlays(t: Thing) {
  const peers = peersOf(t);
  const src = peers.map(sourceOf).filter((s) => s.q !== 0);
  const eqOn = peers.some((o) => cd(o).equipotentials);
  const key = src.map((s) => `${s.p.x.toFixed(1)},${s.p.y.toFixed(1)},${s.q}`).join(';') + (eqOn ? 'E' : '');
  const hit = CACHE.get(t);
  if (hit?.key === key) return hit;
  const lines = fieldLines(src, {
    perUnit: LINES_PER_UC,
    min: 4,
    r0: R + 2,
    sinkR: R,
    step: 6,
    maxSteps: 700,
    bounds: { x0: -100, y0: -100, x1: STAGE_W + 100, y1: GROUND_Y + 100 },
  });
  const eq: { level: number; seg: [Vec, Vec][] }[] = [];
  if (eqOn && src.length) {
    const nx = Math.ceil(STAGE_W / EQ_CELL) + 1;
    const ny = Math.ceil(GROUND_Y / EQ_CELL) + 1;
    const grid = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) grid[j * nx + i] = potentialAt(src, { x: i * EQ_CELL, y: j * EQ_CELL });
    for (const level of EQ_LEVELS)
      eq.push({ level, seg: contourSegments(grid, nx, ny, 0, 0, EQ_CELL, level) });
  }
  const v = { key, lines, eq };
  CACHE.set(t, v);
  return v;
}

const charge: EquipmentDef = {
  type: 'charge',
  label: 'Charge',
  icon: '⊕',
  category: 'electricity',
  synonyms: [
    'point charge',
    'charges',
    'electric charge',
    'positive charge',
    'negative charge',
    'electric field',
    'coulomb',
  ],
  hint: 'Like charges repel, opposite attract: F = kq₁q₂/r². Field lines go from + to −.',
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const d: ChargeData = {
      q: clamp(num(params.q, 5), -10, 10),
      mass: clamp(num(params.mass, 0.1), 0.01, 10),
      lines: params.lines !== false,
      equipotentials: params.equipotentials === true,
    };
    const t = makeThing(ctx, 'charge', d.q < 0 ? 'Negative charge' : 'Positive charge', d);
    const b = circleBody(clamp(at.x, R, STAGE_W - R), Math.min(at.y, GROUND_Y - R - 1), R);
    setMassKg(b, d.mass);
    applySurfaceProps(b, 0.3, 0.2);
    t.bodies.push(b);
    if (params.frozen === true) setFrozen(t, true);
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(charge.create(ctx, { x: s.x, y: s.y }, { ...s.data, frozen: s.frozen }), s);
  },
  step(t, _dt, ctx) {
    const peers = ctx.allThings().filter((o) => o.type === 'charge' && !o.hidden);
    PEERS.set(t, peers);
    const b = t.bodies[0];
    let F = { x: 0, y: 0 };
    let applied = { x: 0, y: 0 };
    for (const o of peers) {
      if (o === t) continue;
      const f = coulombVec(t, o);
      F = { x: F.x + f.x, y: F.y + f.y };
      const m = Math.hypot(f.x, f.y) * CHARGE_FORCE_SCALE;
      const k = m > F_CAP ? F_CAP / m : 1;
      applied = { x: applied.x + f.x * CHARGE_FORCE_SCALE * k, y: applied.y + f.y * CHARGE_FORCE_SCALE * k };
    }
    FORCE.set(t, F);
    if (!b.isStatic) Body.applyForce(b, b.position, { x: applied.x * NEWTON, y: applied.y * NEWTON });
  },
  hitTest: defaultHitTest,
  draw(c, t, rc) {
    const peers = peersOf(t);
    const b = t.bodies[0];
    const q = cd(t).q;
    if (peers[0] === t) {
      const o = overlays(t);
      // Equipotentials: dashed, warm for +V, cool for −V.
      if (o.eq.length) {
        c.save();
        c.lineWidth = 1.2;
        c.setLineDash([5, 5]);
        for (const { level, seg } of o.eq) {
          c.strokeStyle = level > 0 ? 'rgba(255,150,120,.5)' : 'rgba(120,170,255,.5)';
          c.beginPath();
          for (const [a, z] of seg) {
            c.moveTo(a.x, a.y);
            c.lineTo(z.x, z.y);
          }
          c.stroke();
        }
        c.restore();
      }
      if (peers.some((p) => cd(p).lines)) {
        c.save();
        c.strokeStyle = 'rgba(255,214,120,.5)';
        c.fillStyle = 'rgba(255,214,120,.85)';
        c.lineWidth = 1.4;
        for (const L of o.lines) {
          c.beginPath();
          L.points.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
          c.stroke();
          for (const a of arrowsAlong(L.points, 150, 60)) {
            c.beginPath();
            c.moveTo(a.p.x + a.d.x * 5, a.p.y + a.d.y * 5);
            c.lineTo(a.p.x - a.d.x * 4 - a.d.y * 4, a.p.y - a.d.y * 4 + a.d.x * 4);
            c.lineTo(a.p.x - a.d.x * 4 + a.d.y * 4, a.p.y - a.d.y * 4 - a.d.x * 4);
            c.fill();
          }
        }
        c.restore();
      }
    }
    // The charge: red + / blue −, grey when neutral; size grows a little with |q|.
    const r = R;
    c.beginPath();
    c.arc(b.position.x, b.position.y, r, 0, Math.PI * 2);
    c.fillStyle = q > 0 ? '#e05a5a' : q < 0 ? '#3f7fd6' : '#7d8794';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = t.frozen ? 'rgba(200,225,255,.9)' : 'rgba(0,0,0,.4)';
    c.setLineDash(t.frozen ? [5, 4] : []);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#fff';
    c.font = `700 ${Math.round(20 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(q > 0 ? '+' : q < 0 ? '−' : '0', b.position.x, b.position.y + 1);
    c.font = `500 ${Math.round(11 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.fillStyle = rc.theme.textDim;
    c.fillText(`${q > 0 ? '+' : ''}${q} μC`, b.position.x, b.position.y + r + 12);
  },
  props: [
    { key: 'q', label: 'Charge', kind: 'number', min: -10, max: 10, step: 1, unit: 'μC' },
    { key: 'lines', label: 'Field lines', kind: 'toggle' },
    { key: 'equipotentials', label: 'Equipotentials', kind: 'toggle' },
    { key: 'frozen', label: 'Fixed', kind: 'toggle' },
  ],
  getProp(t, key) {
    if (key === 'frozen') return !!t.frozen;
    return cd(t)[key];
  },
  setProp(t, key, value, ctx) {
    const d = cd(t);
    if (key === 'q') {
      d.q = clamp(Math.round(Number(value)), -10, 10);
      t.name = d.q < 0 ? 'Negative charge' : 'Positive charge';
    } else if (key === 'lines') d.lines = Boolean(value);
    else if (key === 'equipotentials') d.equipotentials = Boolean(value);
    else if (key === 'frozen') setFrozen(t, Boolean(value), ctx.world);
  },
  readout(t, rc) {
    const lines = [`q = ${cd(t).q > 0 ? '+' : ''}${cd(t).q} μC`];
    const peers = peersOf(t);
    if (peers.length > 1) {
      const F = FORCE.get(t) ?? { x: 0, y: 0 };
      lines.push(`F = ${rc.fmt(Math.hypot(F.x, F.y), 'N')} (motion scaled ×${CHARGE_FORCE_SCALE})`);
      if (peers.length === 2) {
        const o = peers.find((p) => p !== t)!;
        const r =
          Math.hypot(
            o.bodies[0].position.x - t.bodies[0].position.x,
            o.bodies[0].position.y - t.bodies[0].position.y,
          ) / PX_PER_M;
        lines.push(`r = ${rc.fmt(r, 'm')}  ·  F = kq₁q₂/r²`);
      }
    }
    return lines;
  },
};

register(charge);
