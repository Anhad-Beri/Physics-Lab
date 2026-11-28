import Matter from 'matter-js';
import type { EquipCtx, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { dist } from '../core/math';
import { plugin, type PhysicsWorld } from '../physics/world';

const { Body, Bodies, Query } = Matter;

export const mainBody = (t: Thing): Matter.Body | undefined => t.bodies[0];

export const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const str = (v: unknown, d: string): string => (typeof v === 'string' ? v : d);
export const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);

/** Circle with enough sides to roll smoothly. */
export function circleBody(
  x: number,
  y: number,
  r: number,
  opts: Matter.IChamferableBodyDefinition = {},
): Matter.Body {
  const sides = Math.max(24, Math.min(64, Math.round(r * 1.2)));
  return Bodies.circle(x, y, r, { frictionAir: 0, ...opts }, sides);
}

/** Set mass (kg) even while the body is static (setStatic would otherwise clobber it). */
export function setMassKg(b: Matter.Body, m: number): void {
  const wasStatic = b.isStatic;
  const rest = b.restitution;
  const mu = plugin(b).mu;
  if (wasStatic) Body.setStatic(b, false);
  const inertiaPerMass = b.inertia / b.mass;
  Body.setMass(b, m);
  if (Number.isFinite(inertiaPerMass)) Body.setInertia(b, inertiaPerMass * m);
  else Body.setInertia(b, Infinity);
  if (wasStatic) {
    Body.setStatic(b, true);
    b.friction = 0;
    b.frictionStatic = 0;
    b.restitution = rest;
    if (mu !== undefined) plugin(b).mu = mu;
  }
}

/** Apply bounciness and μ to a body (Matter friction is only used body↔body; surfaces use the custom model). */
export function applySurfaceProps(b: Matter.Body, restitution: number, mu: number): void {
  plugin(b).ownRestitution = restitution;
  plugin(b).ownFriction = mu;
  plugin(b).mu = mu;
  b.restitution = restitution;
  if (b.isStatic) {
    b.friction = 0;
    b.frictionStatic = 0;
  } else {
    b.friction = Math.min(mu, 0.8);
    b.frictionStatic = 0.5;
  }
}

/**
 * Freeze (static until Release) or unfreeze a thing's bodies. Matter's setStatic forces friction 1 and
 * restitution 0, so surface props are restored afterwards (CLAUDE.md gotcha).
 */
export function setFrozen(t: Thing, on: boolean, world?: PhysicsWorld): void {
  for (const b of t.bodies) {
    const p = plugin(b);
    if (p.bound || b.isStatic === on) continue;
    if (on) {
      Body.setStatic(b, true);
      b.friction = 0;
      b.frictionStatic = 0;
      b.restitution = p.ownRestitution ?? 0.3;
    } else {
      Body.setStatic(b, false);
      Body.setVelocity(b, { x: 0, y: 0 });
      Body.setAngularVelocity(b, 0);
      applySurfaceProps(b, p.ownRestitution ?? 0.3, p.ownFriction ?? 0.35);
    }
    world?.contacts.forget(b);
  }
  t.frozen = on;
  if (!on) t.hover = false;
}

/** Release a frozen thing and apply its launch velocity (m/s). */
export function releaseThing(t: Thing, world?: PhysicsWorld): void {
  setFrozen(t, false, world);
  const b = mainBody(t);
  if (b && t.launchV) Body.setVelocity(b, { x: (t.launchV.x * 100) / 60, y: (t.launchV.y * 100) / 60 });
}

const round = (x: number, d = 3): number => {
  const m = 10 ** d;
  return Math.round(x * m) / m;
};

export function baseSerialize(t: Thing, data: Record<string, unknown> = t.data): SerializedThing {
  const b = mainBody(t);
  const pos = b ? b.position : ((t.data.pos as Vec | undefined) ?? { x: 0, y: 0 });
  const s: SerializedThing = {
    id: t.id,
    type: t.type,
    name: t.name,
    x: round(pos.x),
    y: round(pos.y),
    angle: b ? round(b.angle, 5) : 0,
    vx: b && !b.isStatic ? round(b.velocity.x, 5) : 0,
    vy: b && !b.isStatic ? round(b.velocity.y, 5) : 0,
    data: JSON.parse(JSON.stringify(data)) as Record<string, unknown>,
  };
  if (t.frozen) s.frozen = true;
  if (t.hover) s.hover = true;
  if (t.hidden) s.hidden = true;
  if (t.locked) s.locked = true;
  if (b && !b.isStatic && Math.abs(b.angularVelocity) > 1e-9)
    s.data = { ...s.data, av: round(b.angularVelocity, 6) };
  if (t.launchV) s.launchV = { ...t.launchV };
  return s;
}

/** Apply serialized pose/velocity/flags to a freshly created thing. */
export function applyBase(t: Thing, s: SerializedThing, world?: PhysicsWorld): Thing {
  t.id = s.id;
  t.name = s.name;
  const b = mainBody(t);
  if (b) {
    Body.setPosition(b, { x: s.x, y: s.y });
    Body.setAngle(b, s.angle);
    if (!b.isStatic) {
      Body.setVelocity(b, { x: s.vx, y: s.vy });
      Body.setAngularVelocity(b, num(s.data.av, 0));
    }
  }
  t.hidden = s.hidden;
  t.locked = s.locked;
  t.launchV = s.launchV;
  if (s.frozen) setFrozen(t, true, world);
  else if (t.frozen) setFrozen(t, false, world);
  t.hover = s.hover;
  return t;
}

/** Default hit test: exact body hit, then a forgiving 26 px radius around bodies. */
export function defaultHitTest(t: Thing, p: Vec): Hit | null {
  if (t.bodies.length === 0) return null;
  const hits = Query.point(t.bodies, p);
  if (hits.length) return { thing: t, body: hits[hits.length - 1], point: p };
  let best: Matter.Body | null = null;
  let bd = 26;
  for (const b of t.bodies) {
    const ext =
      (b as Matter.Body & { circleRadius?: number }).circleRadius ??
      Math.min(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y) / 2;
    const d = dist(p, b.position) - ext;
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best ? { thing: t, body: best, point: p } : null;
}

export function thingPosition(t: Thing): Vec {
  const b = mainBody(t);
  if (b) return { x: b.position.x, y: b.position.y };
  const p = t.data.pos as Vec | undefined;
  return p ? { ...p } : { x: 0, y: 0 };
}

export function thingRadius(t: Thing): number {
  let r = 20;
  for (const b of t.bodies)
    r = Math.max(r, Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y) / 2);
  return r;
}

/** New empty thing shell. */
export function makeThing(
  ctx: EquipCtx,
  type: string,
  name: string,
  data: Record<string, unknown> = {},
): Thing {
  return {
    id: ctx.newId(type),
    type,
    name,
    bodies: [],
    constraints: [],
    data,
    bornAt: typeof performance !== 'undefined' ? performance.now() : 0,
  };
}
