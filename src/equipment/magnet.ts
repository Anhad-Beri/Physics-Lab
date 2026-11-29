import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, NEWTON, PX_PER_M, STAGE_H, STAGE_W } from '../core/units';
import { arrowsAlong, fieldAt, fieldLines, type FieldLine, type Source } from '../physics/fields';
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

const { Bodies, Body } = Matter;

const LEN = 120;
const THICK = 30;
/** Poles sit this far from the centre (fraction of the length). */
const POLE = 0.4;
/** Force constant for the scaled pole–pole force (N·m² per strength²). */
export const MAGNET_K = 0.25;
/** Softening (m) and per-pair cap (N) keep close encounters calm. */
const SOFT_M = 0.12;
const F_CAP = 40;
const COMPASS_GAP = 80;

interface MagnetData extends Record<string, unknown> {
  /** Pole strength (1–10, arbitrary units). */
  strength: number;
  lines: boolean;
  compass: boolean;
  mass: number;
}

const md = (t: Thing): MagnetData => t.data as MagnetData;
/** All magnets in the lab (refreshed each step; draw() has no context). */
const PEERS = new WeakMap<Thing, Thing[]>();
/** Force on each magnet last step (N), for the readout. */
const FORCE = new WeakMap<Thing, number>();
const LINE_CACHE = new WeakMap<Thing, { key: string; lines: FieldLine[] }>();

/** N (+) and S (−) poles of a magnet (stage px). */
export function poles(t: Thing): [Source, Source] {
  const b = t.bodies[0];
  const ux = Math.cos(b.angle);
  const uy = Math.sin(b.angle);
  const d = LEN * POLE;
  const s = md(t).strength;
  return [
    { p: { x: b.position.x + ux * d, y: b.position.y + uy * d }, q: s },
    { p: { x: b.position.x - ux * d, y: b.position.y - uy * d }, q: -s },
  ];
}

const peersOf = (t: Thing) => PEERS.get(t) ?? [t];
const allSources = (t: Thing) => peersOf(t).flatMap(poles);

/** Pole–pole force (N) on pole a from pole b: like poles repel. Scaled for visibility. */
export function poleForce(a: Source, b: Source): Vec {
  const dx = (a.p.x - b.p.x) / PX_PER_M;
  const dy = (a.p.y - b.p.y) / PX_PER_M;
  const r2 = dx * dx + dy * dy + SOFT_M * SOFT_M;
  const r = Math.sqrt(r2);
  const F = Math.max(-F_CAP, Math.min(F_CAP, (MAGNET_K * a.q * b.q) / r2));
  return { x: (F * dx) / r, y: (F * dy) / r };
}

export function magnetLines(t: Thing): FieldLine[] {
  const src = allSources(t);
  const key = src.map((s) => `${s.p.x.toFixed(1)},${s.p.y.toFixed(1)},${s.q}`).join(';');
  const hit = LINE_CACHE.get(t);
  if (hit?.key === key) return hit.lines;
  const [N] = poles(t);
  const from = src.filter((s) => s.q > 0 && Math.hypot(s.p.x - N.p.x, s.p.y - N.p.y) < 0.5);
  const lines = fieldLines(src, {
    perUnit: 2,
    min: 8,
    r0: 8,
    sinkR: 9,
    step: 6,
    maxSteps: 500,
    bounds: { x0: -200, y0: -200, x1: STAGE_W + 200, y1: STAGE_H + 200 },
    from,
    phase: () => t.bodies[0].angle,
  });
  LINE_CACHE.set(t, { key, lines });
  return lines;
}

const magnet: EquipmentDef = {
  type: 'magnet',
  label: 'Bar magnet',
  icon: '🧲',
  category: 'electricity',
  synonyms: ['bar magnet', 'magnets', 'magnetic field', 'dipole'],
  hint: 'Field lines leave N and enter S. Two magnets attract or repel (forces scaled for visibility).',
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const d: MagnetData = {
      strength: clamp(num(params.strength, 5), 1, 10),
      lines: params.lines !== false,
      compass: params.compass === true,
      mass: clamp(num(params.mass, 0.5), 0.05, 20),
    };
    const t = makeThing(ctx, 'magnet', 'Magnet', d);
    const p = { x: clamp(at.x, LEN, STAGE_W - LEN), y: Math.min(at.y, GROUND_Y - THICK / 2 - 1) };
    const b = Bodies.rectangle(p.x, p.y, LEN, THICK, { chamfer: { radius: 4 }, angle: num(params.angle, 0) });
    setMassKg(b, d.mass);
    applySurfaceProps(b, 0.2, 0.4);
    t.bodies.push(b);
    if (params.frozen === true) setFrozen(t, true);
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(
      magnet.create(ctx, { x: s.x, y: s.y }, { ...s.data, angle: s.angle, frozen: s.frozen }),
      s,
    );
  },
  step(t, _dt, ctx) {
    const peers = ctx.allThings().filter((o) => o.type === 'magnet' && !o.hidden);
    PEERS.set(t, peers);
    const b = t.bodies[0];
    let total = { x: 0, y: 0 };
    for (const o of peers) {
      if (o === t) continue;
      for (const a of poles(t))
        for (const q of poles(o)) {
          const f = poleForce(a, q);
          total = { x: total.x + f.x, y: total.y + f.y };
          if (!b.isStatic) Body.applyForce(b, a.p, { x: f.x * NEWTON, y: f.y * NEWTON });
        }
    }
    FORCE.set(t, Math.hypot(total.x, total.y));
  },
  hitTest: defaultHitTest,
  draw(c, t, rc) {
    const d = md(t);
    const b = t.bodies[0];
    const peers = peersOf(t);
    // Compass grid: drawn once (by the first magnet that has it on).
    if (d.compass && peers.find((o) => md(o).compass) === t) {
      const src = allSources(t);
      for (let y = COMPASS_GAP / 2; y < GROUND_Y; y += COMPASS_GAP)
        for (let x = COMPASS_GAP / 2; x < STAGE_W; x += COMPASS_GAP) {
          if (
            peers.some((o) => Math.hypot(o.bodies[0].position.x - x, o.bodies[0].position.y - y) < LEN * 0.6)
          )
            continue;
          const f = fieldAt(src, { x, y });
          const m = Math.hypot(f.x, f.y);
          if (m === 0) continue;
          const ux = f.x / m;
          const uy = f.y / m;
          c.lineWidth = 3;
          c.strokeStyle = '#e05a5a';
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + ux * 12, y + uy * 12);
          c.stroke();
          c.strokeStyle = '#9aa4b2';
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x - ux * 12, y - uy * 12);
          c.stroke();
        }
    }
    // Field lines from this magnet's N pole (through the combined field), with direction arrows.
    if (d.lines) {
      c.save();
      c.strokeStyle = 'rgba(124,200,255,.55)';
      c.fillStyle = 'rgba(124,200,255,.8)';
      c.lineWidth = 1.5;
      for (const L of magnetLines(t)) {
        c.beginPath();
        L.points.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
        c.stroke();
        for (const a of arrowsAlong(L.points, 140, 70)) {
          c.beginPath();
          c.moveTo(a.p.x + a.d.x * 5, a.p.y + a.d.y * 5);
          c.lineTo(a.p.x - a.d.x * 4 - a.d.y * 4, a.p.y - a.d.y * 4 + a.d.x * 4);
          c.lineTo(a.p.x - a.d.x * 4 + a.d.y * 4, a.p.y - a.d.y * 4 - a.d.x * 4);
          c.fill();
        }
      }
      c.restore();
    }
    // The bar: red N half, blue S half.
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    c.fillStyle = '#3f7fd6';
    c.fillRect(-LEN / 2, -THICK / 2, LEN / 2, THICK);
    c.fillStyle = '#e05a5a';
    c.fillRect(0, -THICK / 2, LEN / 2, THICK);
    c.strokeStyle = t.frozen ? 'rgba(200,225,255,.85)' : 'rgba(0,0,0,.45)';
    c.setLineDash(t.frozen ? [6, 5] : []);
    c.lineWidth = 2;
    c.strokeRect(-LEN / 2, -THICK / 2, LEN, THICK);
    c.setLineDash([]);
    c.fillStyle = '#fff';
    c.font = `700 ${Math.round(15 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('N', LEN / 4, 1);
    c.fillText('S', -LEN / 4, 1);
    c.restore();
    if (peers.length > 1) {
      c.font = `500 ${Math.round(11 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
      c.fillStyle = rc.theme.textDim;
      c.textAlign = 'center';
      const ext = Math.abs(Math.sin(b.angle)) * (LEN / 2) + Math.abs(Math.cos(b.angle)) * (THICK / 2);
      c.fillText('forces not to scale', b.position.x, b.position.y + ext + 14);
    }
  },
  props: [
    { key: 'strength', label: 'Strength', kind: 'number', min: 1, max: 10, step: 1 },
    { key: 'lines', label: 'Field lines', kind: 'toggle' },
    { key: 'compass', label: 'Compass grid', kind: 'toggle' },
    { key: 'frozen', label: 'Fixed', kind: 'toggle' },
  ],
  getProp(t, key) {
    if (key === 'frozen') return !!t.frozen;
    return md(t)[key];
  },
  setProp(t, key, value, ctx) {
    const d = md(t);
    if (key === 'strength') d.strength = clamp(Number(value), 1, 10);
    else if (key === 'lines') d.lines = Boolean(value);
    else if (key === 'compass') d.compass = Boolean(value);
    else if (key === 'frozen') setFrozen(t, Boolean(value), ctx.world);
  },
  readout(t, rc) {
    const lines = [`strength ${md(t).strength}  ·  lines leave N, enter S`];
    if (peersOf(t).length > 1) lines.push(`F = ${rc.fmt(FORCE.get(t) ?? 0, 'N')} (scaled for visibility)`);
    return lines;
  },
  twoHand(t, g) {
    const b = t.bodies[0];
    Body.setAngle(b, g.start.angle + (g.rotation * Math.PI) / 180);
    Body.setAngularVelocity(b, 0);
    return `${Math.round(((((b.angle * 180) / Math.PI) % 360) + 360) % 360)}°`;
  },
};

register(magnet);
