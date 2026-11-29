import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, ThingId, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, NEWTON, PX_PER_M } from '../core/units';
import { baseSerialize, makeThing, mainBody, num } from './base';
import { register } from './registry';

const { Body, Constraint } = Matter;

/**
 * Attachable connectors (spec 01 §5.3, spec 03 §9): rope (inextensible, slack-able), rod (rigid),
 * spring (Hooke) between two things or a thing and a fixed point. Body-less things: their endpoints
 * live in `data`.
 */
export type LinkKind = 'rope' | 'rod' | 'spring';

export interface LinkEnd {
  /** Attached thing (null = fixed world point). */
  id: ThingId | null;
  /** Offset in the attached body's frame (px), or the world point when fixed. */
  off: Vec;
}

interface LinkData extends Record<string, unknown> {
  a: LinkEnd;
  b: LinkEnd;
  /** Rope/rod length or spring rest length (px). */
  len: number;
  /** Spring stiffness (N/m). */
  k: number;
  /** Smoothed tension (N); positive = pulling. Runtime, also serialized for readouts. */
  tension: number;
}

const dataOf = (t: Thing): LinkData => t.data as LinkData;
/** Standalone rope / rod length (px). */
const STANDALONE_LEN = 150;
/** The lab each link lives in (draw() gets no context; links resolve their ends through it). */
const CTX = new WeakMap<Thing, EquipCtx>();
const TYPE: Record<LinkKind, string> = { rope: 'rope', rod: 'rod', spring: 'springLink' };

interface Resolved {
  p: Vec;
  body: Matter.Body | null;
}

function endBody(ctx: EquipCtx, e: LinkEnd): Matter.Body | null {
  if (!e.id) return null;
  const t = ctx.getThing(e.id);
  return t ? (mainBody(t) ?? null) : null;
}

function resolve(ctx: EquipCtx, e: LinkEnd): Resolved {
  const b = endBody(ctx, e);
  if (!b) return { p: { ...e.off }, body: null };
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return {
    p: { x: b.position.x + e.off.x * c - e.off.y * s, y: b.position.y + e.off.x * s + e.off.y * c },
    body: b,
  };
}

/** If an attached thing disappeared, pin that end where it was. */
function pinOrphans(t: Thing, ctx: EquipCtx): void {
  const d = dataOf(t);
  for (const k of ['a', 'b'] as const) {
    const e = d[k];
    if (e.id && !ctx.getThing(e.id)) {
      const last = t.data[`${k}Last`] as Vec | undefined;
      d[k] = { id: null, off: last ?? { ...e.off } };
    }
  }
}

const invMass = (b: Matter.Body | null) => (!b || b.isStatic ? 0 : 1 / b.mass);

/**
 * Rope constraint (position level, after Matter integrates): when stretched beyond L, project the ends
 * back to L and remove the separating relative velocity, mass-weighted. Returns the tension (N).
 */
export function solveRope(A: Resolved, B: Resolved, L: number, dt: number): number {
  const dx = B.p.x - A.p.x;
  const dy = B.p.y - A.p.y;
  const d = Math.hypot(dx, dy);
  if (d <= L || d === 0) return 0;
  const wa = invMass(A.body);
  const wb = invMass(B.body);
  const w = wa + wb;
  if (w === 0) return 0;
  const n = { x: dx / d, y: dy / d };
  const excess = d - L;
  if (A.body && wa) Body.translate(A.body, { x: (n.x * excess * wa) / w, y: (n.y * excess * wa) / w });
  if (B.body && wb) Body.translate(B.body, { x: (-n.x * excess * wb) / w, y: (-n.y * excess * wb) / w });
  // Relative velocity along the rope (px/step); positive = separating.
  const va = A.body ? A.body.velocity : { x: 0, y: 0 };
  const vb = B.body ? B.body.velocity : { x: 0, y: 0 };
  const vrel = (vb.x - va.x) * n.x + (vb.y - va.y) * n.y;
  if (vrel <= 0) return 0;
  const j = vrel / w; // kg·px/step
  if (A.body && wa) Body.setVelocity(A.body, { x: va.x + j * wa * n.x, y: va.y + j * wa * n.y });
  if (B.body && wb) Body.setVelocity(B.body, { x: vb.x - j * wb * n.x, y: vb.y - j * wb * n.y });
  // Impulse in N·s = j × (m/s per px/step) = j × 0.6; tension = impulse / dt.
  return (j * 0.6) / dt;
}

function rodConstraint(t: Thing, ctx: EquipCtx): Matter.Constraint | null {
  const d = dataOf(t);
  const ba = endBody(ctx, d.a);
  const bb = endBody(ctx, d.b);
  if (!ba && !bb) return null;
  const c = Constraint.create({
    bodyA: ba ?? undefined,
    pointA: ba ? { ...d.a.off } : { ...d.a.off },
    bodyB: bb ?? undefined,
    pointB: bb ? { ...d.b.off } : { ...d.b.off },
    length: d.len,
    stiffness: 1,
    damping: 0,
  });
  return c;
}

/** Keep the rod's Matter constraint pointing at the current bodies (things can rebuild their bodies). */
function syncRod(t: Thing, ctx: EquipCtx): void {
  const d = dataOf(t);
  const want = [endBody(ctx, d.a), endBody(ctx, d.b)];
  const c = t.constraints[0];
  if (c && (c.bodyA ?? null) === want[0] && (c.bodyB ?? null) === want[1]) return;
  if (c) ctx.world.removeConstraint(c);
  t.constraints = [];
  const nc = rodConstraint(t, ctx);
  if (nc) {
    t.constraints.push(nc);
    ctx.world.addConstraint(nc);
  }
}

function linkPoints(t: Thing, ctx: EquipCtx): [Resolved, Resolved] {
  const d = dataOf(t);
  const A = resolve(ctx, d.a);
  const B = resolve(ctx, d.b);
  t.data.aLast = A.p;
  t.data.bLast = B.p;
  return [A, B];
}

function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}

function drawEnds(g: CanvasRenderingContext2D, a: Vec, b: Vec, d: LinkData): void {
  for (const [p, e] of [
    [a, d.a],
    [b, d.b],
  ] as const) {
    g.beginPath();
    g.arc(p.x, p.y, e.id ? 4 : 7, 0, Math.PI * 2);
    g.fillStyle = e.id ? '#fff' : '#9aa4b2';
    g.fill();
    if (!e.id) {
      g.strokeStyle = 'rgba(0,0,0,.5)';
      g.lineWidth = 2;
      g.stroke();
    }
  }
}

function drawSpringCoil(g: CanvasRenderingContext2D, a: Vec, b: Vec): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  const n = { x: -dy / L, y: dx / L };
  const coils = 12;
  g.beginPath();
  g.moveTo(a.x, a.y);
  for (let i = 1; i < coils * 2; i++) {
    const f = 0.08 + (0.84 * i) / (coils * 2);
    const s = i % 2 ? 9 : -9;
    g.lineTo(a.x + dx * f + n.x * s, a.y + dy * f + n.y * s);
  }
  g.lineTo(b.x, b.y);
  g.stroke();
}

function makeLinkDef(kind: LinkKind): EquipmentDef {
  const label = kind === 'rope' ? 'Rope' : kind === 'rod' ? 'Rod' : 'Spring link';
  const def: EquipmentDef = {
    type: TYPE[kind],
    label,
    icon: kind === 'rope' ? '🪢' : kind === 'rod' ? '🦯' : '➰',
    // Rope and rod are menu items too (a hanging bob); springs come from the Attach tool.
    category: kind === 'spring' ? 'draw' : 'mechanics',
    menu: kind !== 'spring',
    hint:
      kind === 'rope'
        ? 'Inextensible rope: goes slack when pushed, shows its tension. Attach tool links it to anything.'
        : kind === 'rod'
          ? 'Rigid rod: pushes and pulls. Attach tool links it to anything.'
          : undefined,
    synonyms:
      kind === 'rope'
        ? ['string', 'cord', 'rope']
        : kind === 'rod'
          ? ['rod', 'stick', 'bar']
          : ['attached spring'],
    layer: 'front',
    create(ctx, at, params = {}) {
      let a = params.a as LinkEnd | undefined;
      let b = params.b as LinkEnd | undefined;
      if (!a && !b && kind !== 'spring' && ctx.spawn && params.bob !== false) {
        // Standalone (from the menu): a fixed point at `at` with a 1 kg ball hanging 1.5 m below.
        const len = clamp(num(params.len, STANDALONE_LEN), 20, 3000);
        const top = { x: at.x, y: clamp(at.y, 20, GROUND_Y - len - 40) };
        const bob = ctx.spawn('ball', { x: top.x, y: top.y + len }, { mass: 1, size: 0.75 });
        a = { id: null, off: top };
        b = { id: bob.id, off: { x: 0, y: 0 } };
      }
      a ??= { id: null, off: { x: at.x, y: at.y - 150 } };
      b ??= { id: null, off: { ...at } };
      const d: LinkData = {
        a: { ...a, off: { ...a.off } },
        b: { ...b, off: { ...b.off } },
        len: 0,
        k: 50,
        tension: 0,
      };
      const t = makeThing(ctx, TYPE[kind], label, d);
      CTX.set(t, ctx);
      const [A, B] = linkPoints(t, ctx);
      d.len = clamp(num(params.len, Math.hypot(B.p.x - A.p.x, B.p.y - A.p.y)), 5, 3000);
      d.k = clamp(num(params.k, 50), 1, 1000);
      if (kind === 'rod') {
        const c = rodConstraint(t, ctx);
        if (c) t.constraints.push(c);
      }
      return t;
    },
    serialize(t) {
      const d = dataOf(t);
      // Ends as they are now (after a load there may not have been a step yet).
      const ctx = CTX.get(t);
      if (ctx)
        try {
          linkPoints(t, ctx);
        } catch {
          /* an end is missing: keep the last known points */
        }
      const mid = {
        x: ((t.data.aLast as Vec)?.x ?? 0) / 2 + ((t.data.bLast as Vec)?.x ?? 0) / 2,
        y: ((t.data.aLast as Vec)?.y ?? 0) / 2 + ((t.data.bLast as Vec)?.y ?? 0) / 2,
      };
      t.data.pos = mid;
      return baseSerialize(t, { a: d.a, b: d.b, len: d.len, k: d.k });
    },
    deserialize(ctx: EquipCtx, s: SerializedThing) {
      const t = def.create(ctx, { x: s.x, y: s.y }, s.data);
      t.id = s.id;
      t.name = s.name;
      t.hidden = s.hidden;
      t.locked = s.locked;
      CTX.set(t, ctx);
      return t;
    },
    step(t, _dt, ctx) {
      CTX.set(t, ctx);
      pinOrphans(t, ctx);
      if (kind === 'rod') syncRod(t, ctx);
      if (kind !== 'spring') return;
      const d = dataOf(t);
      const [A, B] = linkPoints(t, ctx);
      const dx = B.p.x - A.p.x;
      const dy = B.p.y - A.p.y;
      const L = Math.hypot(dx, dy);
      if (L === 0) return;
      // Hooke: F = k·Δx (N); Matter force = k·Δx_px·1e-6 (CLAUDE.md gotcha).
      const fN = (d.k * (L - d.len)) / PX_PER_M;
      d.tension = fN;
      const f = { x: (fN * NEWTON * dx) / L, y: (fN * NEWTON * dy) / L };
      if (A.body && !A.body.isStatic) Body.applyForce(A.body, A.p, f);
      if (B.body && !B.body.isStatic) Body.applyForce(B.body, B.p, { x: -f.x, y: -f.y });
    },
    postStep(t, dt, ctx) {
      CTX.set(t, ctx);
      const d = dataOf(t);
      if (kind === 'rope') {
        const [A, B] = linkPoints(t, ctx);
        const T = solveRope(A, B, d.len, dt);
        // Slack (shorter than L after the solve): no tension at all, no smoothing tail.
        const slack = Math.hypot(B.p.x - A.p.x, B.p.y - A.p.y) < d.len - 0.5 && T === 0;
        d.tension = slack ? 0 : d.tension * 0.7 + T * 0.3;
      }
    },
    draw(g, t) {
      const ctx = CTX.get(t);
      if (!ctx) return;
      const d = dataOf(t);
      const [A, B] = linkPoints(t, ctx);
      const a = A.p;
      const b = B.p;
      g.save();
      g.lineCap = 'round';
      if (kind === 'rope') {
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        g.strokeStyle = '#d9b37a';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(a.x, a.y);
        if (dist < d.len - 1) {
          // Slack: sag the rope (quadratic curve, control point dropped by the spare length).
          const sag = Math.sqrt(Math.max(0, d.len * d.len - dist * dist)) / 2;
          g.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
        } else g.lineTo(b.x, b.y);
        g.stroke();
      } else if (kind === 'rod') {
        g.strokeStyle = '#9aa4b2';
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      } else {
        g.strokeStyle = '#7cf0c5';
        g.lineWidth = 2.5;
        drawSpringCoil(g, a, b);
      }
      drawEnds(g, a, b, d);
      g.restore();
    },
    hitTest(t, p): Hit | null {
      const a = t.data.aLast as Vec | undefined;
      const b = t.data.bLast as Vec | undefined;
      if (!a || !b) return null;
      return segDist(p, a, b) < 12 ? { thing: t, point: p } : null;
    },
    props:
      kind === 'spring'
        ? [
            { key: 'k', label: 'Stiffness k', unit: 'N/m', kind: 'number', min: 1, max: 1000, step: 5 },
            { key: 'length', label: 'Rest length', unit: 'm', kind: 'number', min: 0.05, max: 30, step: 0.1 },
          ]
        : [{ key: 'length', label: 'Length', unit: 'm', kind: 'number', min: 0.05, max: 30, step: 0.1 }],
    getProp(t, key) {
      const d = dataOf(t);
      if (key === 'length') return d.len / PX_PER_M;
      if (key === 'k') return d.k;
      return undefined;
    },
    setProp(t, key, value, ctx) {
      const d = dataOf(t);
      if (key === 'length') d.len = clamp(Number(value) * PX_PER_M, 5, 3000);
      else if (key === 'k') d.k = clamp(Number(value), 1, 1000);
      if (kind === 'rod') {
        for (const c of t.constraints) ctx.world.removeConstraint(c);
        t.constraints = [];
        syncRod(t, ctx);
      }
    },
    readout(t, rc) {
      const d = dataOf(t);
      const L = rc.fmt(d.len / PX_PER_M, 'm');
      if (kind === 'spring') {
        const a = t.data.aLast as Vec | undefined;
        const b = t.data.bLast as Vec | undefined;
        const x = a && b ? (Math.hypot(b.x - a.x, b.y - a.y) - d.len) / PX_PER_M : 0;
        return [
          `k = ${d.k} N/m  ·  rest ${L}`,
          `x = ${rc.fmt(x, 'm')}  ·  F = ${rc.fmt(Math.abs(d.k * x), 'N')}`,
        ];
      }
      if (kind === 'rope') {
        const T = d.tension < 0.01 ? 0 : d.tension;
        return [`L = ${L}`, T === 0 ? 'slack (T = 0)' : `T = ${rc.fmt(T, 'N')}`];
      }
      return [`L = ${L} (rigid)`];
    },
    position(t) {
      const a = (t.data.aLast as Vec | undefined) ?? { x: 0, y: 0 };
      const b = (t.data.bLast as Vec | undefined) ?? a;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    },
  };
  return def;
}

export const LINK_TYPES = TYPE;
for (const k of ['rope', 'rod', 'spring'] as LinkKind[]) register(makeLinkDef(k));

/** Both ends of a link in world coordinates (FBD tension arrows), or null for non-links. */
export function linkEnds(
  t: Thing,
): { a: { p: Vec; id: string | null }; b: { p: Vec; id: string | null }; tension: number } | null {
  const ctx = CTX.get(t);
  if (!ctx || !(Object.values(TYPE) as string[]).includes(t.type)) return null;
  const d = dataOf(t);
  return {
    a: { p: resolve(ctx, d.a).p, id: d.a.id },
    b: { p: resolve(ctx, d.b).p, id: d.b.id },
    tension: d.tension,
  };
}
