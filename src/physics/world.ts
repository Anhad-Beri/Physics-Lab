import Matter from 'matter-js';
import type { Thing, Vec, WorldApi } from '../core/types';
import { EventBus } from '../core/events';
import { GROUND_Y, SPEED_CAP, STAGE_H, STAGE_W, STEP_MS, gToEngine } from '../core/units';
import { ContactTracker } from './contacts';
import { SurfaceFriction } from './forces/surfaceFriction';
import { recordAfter, recordBefore } from './velocity';
import { AirDrag } from './forces/air';
import { ImpactRestitution } from './forces/impacts';

const { Engine, Bodies, Body, Composite, Events } = Matter;

/** A force model runs once per fixed step, before Matter integrates. */
export interface ForceModel {
  name: string;
  apply(world: PhysicsWorld): void;
}

export interface BodyPlugin {
  /** Surface/material friction coefficient used by the custom Coulomb model. */
  mu?: number;
  /** Matter restitution/friction to restore after unfreezing. */
  ownRestitution?: number;
  ownFriction?: number;
  /** Width in px used by air drag (defaults to the AABB width). */
  dragWidth?: number;
  /** Excluded from the custom surface friction (e.g. it moves itself). */
  noSurfaceFriction?: boolean;
  /** Belt velocity (px/step along the surface tangent) for conveyor surfaces. */
  beltSpeed?: number;
  /** Body ignores rescue (e.g. intentionally off-stage). */
  noRescue?: boolean;
  /** Inertia already corrected to the physical value (see physicalInertia). */
  inertiaFixed?: boolean;
  /** Local vertices at angle 0, for recovering a body whose state became NaN. */
  shape?: Vec[];
  /** Bounds are part of the world, not of a thing. */
  bound?: boolean;
}

export const plugin = (b: Matter.Body): BodyPlugin => b.plugin as BodyPlugin;

/**
 * Matter multiplies polygon inertia by 4 (Body._inertiaScale) for stacking stability, which makes discs
 * roll like I = 2mr². Undo it once per body so rolling matches textbook values (DECISIONS.md).
 */
export function physicalInertia(b: Matter.Body): void {
  const p = plugin(b);
  if (b.isStatic || p.inertiaFixed || !Number.isFinite(b.inertia)) return;
  Matter.Body.setInertia(b, b.inertia / 4);
  p.inertiaFixed = true;
}

function rememberShape(b: Matter.Body): void {
  if (b.parts.length > 1 || plugin(b).shape) return;
  const c = Math.cos(-b.angle);
  const s = Math.sin(-b.angle);
  plugin(b).shape = b.vertices.map((v) => {
    const dx = v.x - b.position.x;
    const dy = v.y - b.position.y;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  });
}

/** Rebuild a single-part body at a position after its state became NaN (keeps mass and inertia). */
function restoreShape(b: Matter.Body, at: Vec): void {
  const shape = plugin(b).shape;
  const mass = Number.isFinite(b.mass) ? b.mass : 1;
  const inertia = b.inertia;
  // Matter's typings omit the Verlet 'prev' fields.
  const raw = b as Matter.Body & { anglePrev: number; positionPrev: Vec };
  raw.angle = 0;
  raw.anglePrev = 0;
  raw.position.x = raw.positionPrev.x = at.x;
  raw.position.y = raw.positionPrev.y = at.y;
  if (shape)
    Body.setVertices(
      b,
      shape.map((v) => ({ x: v.x + at.x, y: v.y + at.y })),
    );
  Body.setMass(b, mass);
  if (Number.isFinite(inertia)) Body.setInertia(b, inertia);
}

const BOUND_T = 400;
const RESCUE_MARGIN = 150;

export class PhysicsWorld implements WorldApi {
  readonly engine: Matter.Engine;
  readonly contacts: ContactTracker;
  readonly bus: EventBus;
  bounds: Matter.Body[] = [];
  forces: ForceModel[] = [];
  /** Custom Coulomb friction; always runs after the other force models. */
  readonly friction = new SurfaceFriction();
  /** Runs after Matter integrates (ropes, pulleys, post-step corrections). */
  postSteps: { name: string; apply(world: PhysicsWorld): void }[] = [];
  private bodyThing = new Map<number, Thing>();
  private _g = 9.81;
  air = false;
  groundMu = 0.5;
  stepCount = 0;
  /** Ideal restitution for dynamic–dynamic impacts (see forces/impacts.ts). */
  readonly impacts = new ImpactRestitution();
  /** Things that the app knows about (for force models). Maintained by the scene. */
  things: () => Thing[] = () => [];

  constructor(opts: { g?: number; bus?: EventBus } = {}) {
    this.bus = opts.bus ?? new EventBus();
    this.engine = Engine.create({ enableSleeping: false });
    this.engine.positionIterations = 8;
    this.engine.velocityIterations = 6;
    this.engine.constraintIterations = 4;
    this.g = opts.g ?? 9.81;
    this.contacts = new ContactTracker(this);
    Events.on(this.engine, 'collisionStart', (e) => {
      this.contacts.record(e.pairs);
      this.impacts.record(e.pairs, this.g);
      this.emitCollisions(e.pairs);
    });
    Events.on(this.engine, 'collisionActive', (e) => this.contacts.record(e.pairs));
    this.forces.push(new AirDrag());
    this.buildBounds();
  }

  get g(): number {
    return this._g;
  }
  set g(v: number) {
    this._g = v;
    this.engine.gravity.x = 0;
    this.engine.gravity.y = gToEngine(v);
    this.engine.gravity.scale = 0.001;
  }

  /** Ground, ceiling and side walls at the stage bounds. */
  buildBounds(): void {
    for (const b of this.bounds) Composite.remove(this.engine.world, b);
    const t = BOUND_T;
    const opts = { isStatic: true, label: 'bound' };
    const ground = Bodies.rectangle(STAGE_W / 2, GROUND_Y + t / 2, STAGE_W + 2 * t, t, {
      ...opts,
      label: 'ground',
    });
    const ceiling = Bodies.rectangle(STAGE_W / 2, -t / 2, STAGE_W + 2 * t, t, { ...opts, label: 'ceiling' });
    const left = Bodies.rectangle(-t / 2, STAGE_H / 2, t, STAGE_H + 2 * t, { ...opts, label: 'wallL' });
    const right = Bodies.rectangle(STAGE_W + t / 2, STAGE_H / 2, t, STAGE_H + 2 * t, {
      ...opts,
      label: 'wallR',
    });
    this.bounds = [ground, ceiling, left, right];
    for (const b of this.bounds) {
      this.setSurface(b, b === ground ? this.groundMu : 0.3);
      plugin(b).bound = true;
    }
    Composite.add(this.engine.world, this.bounds);
  }

  get ground(): Matter.Body {
    return this.bounds[0];
  }

  /**
   * Make a static surface use the custom Coulomb model: Matter friction 0, own μ.
   * Must be called after setStatic (which forces friction 1 / restitution 0).
   */
  setSurface(b: Matter.Body, mu: number, restitution = 0): void {
    b.friction = 0;
    b.frictionStatic = 0;
    b.frictionAir = 0;
    b.restitution = restitution;
    plugin(b).mu = mu;
  }

  addBody(b: Matter.Body, thing?: Thing): void {
    if (thing) this.bodyThing.set(b.id, thing);
    // LiveLab uses its own quadratic drag; Matter's frictionAir (default 0.01) is always off.
    b.frictionAir = 0;
    for (const p of b.parts) p.frictionAir = 0;
    physicalInertia(b);
    rememberShape(b);
    Composite.add(this.engine.world, b);
  }

  removeBody(b: Matter.Body): void {
    this.bodyThing.delete(b.id);
    this.contacts.forget(b);
    this.friction.forget(b);
    Composite.remove(this.engine.world, b);
  }

  addConstraint(c: Matter.Constraint): void {
    Composite.add(this.engine.world, c);
  }

  removeConstraint(c: Matter.Constraint): void {
    Composite.remove(this.engine.world, c);
  }

  addThing(t: Thing): void {
    for (const b of t.bodies) this.addBody(b, t);
    for (const c of t.constraints) this.addConstraint(c);
  }

  removeThing(t: Thing): void {
    for (const b of t.bodies) this.removeBody(b);
    for (const c of t.constraints) this.removeConstraint(c);
  }

  /** Did the body touch anything (surface or another body) during the step that just ran? */
  touching(b: Matter.Body): boolean {
    return this.contacts.pendingSurface(b.id) || this.contacts.pending.some((p) => p.a === b || p.b === b);
  }

  forget(b: Matter.Body): void {
    this.contacts.forget(b);
    this.friction.forget(b);
  }

  thingOf(b: Matter.Body): Thing | undefined {
    return (
      this.bodyThing.get(b.id) ?? (b.parent && b.parent !== b ? this.bodyThing.get(b.parent.id) : undefined)
    );
  }

  allBodies(): Matter.Body[] {
    return Composite.allBodies(this.engine.world);
  }

  dynamicBodies(): Matter.Body[] {
    return this.allBodies().filter((b) => !b.isStatic);
  }

  /** One fixed 1/60 s step: custom forces → Matter → speed cap/rescue → post steps. */
  step(): void {
    this.contacts.beginStep();
    const dyn = this.dynamicBodies();
    for (const b of dyn) recordBefore(b);
    for (const f of this.forces) {
      try {
        f.apply(this);
      } catch (e) {
        console.warn(`[physics] force ${f.name} failed`, e);
      }
    }
    this.friction.apply(this);
    Engine.update(this.engine, STEP_MS);
    this.impacts.apply();
    this.friction.post(this);
    for (const p of this.postSteps) {
      try {
        p.apply(this);
      } catch (e) {
        console.warn(`[physics] post-step ${p.name} failed`, e);
      }
    }
    this.capAndRescue();
    for (const b of dyn) recordAfter(b);
    this.stepCount++;
  }

  private capAndRescue(): void {
    for (const b of this.dynamicBodies()) {
      const v = b.velocity;
      const s = Math.hypot(v.x, v.y);
      if (s > SPEED_CAP) Body.setVelocity(b, { x: (v.x / s) * SPEED_CAP, y: (v.y / s) * SPEED_CAP });
      if (!Number.isFinite(b.position.x) || !Number.isFinite(b.position.y) || !Number.isFinite(s)) {
        this.rescue(b, true);
        continue;
      }
      if (plugin(b).noRescue) continue;
      const p = b.position;
      if (
        p.x < -RESCUE_MARGIN ||
        p.x > STAGE_W + RESCUE_MARGIN ||
        p.y > STAGE_H + RESCUE_MARGIN ||
        p.y < -RESCUE_MARGIN - 450
      ) {
        this.rescue(b, false);
      }
    }
  }

  /** Put a body back above the ground at rest and announce it. */
  rescue(b: Matter.Body, invalid: boolean): void {
    const p = b.position;
    const x = Number.isFinite(p.x) ? Math.min(Math.max(p.x, 80), STAGE_W - 80) : STAGE_W / 2;
    const target = { x, y: GROUND_Y - 200 };
    if (invalid) {
      restoreShape(b, target);
    } else {
      Body.setPosition(b, target);
    }
    Body.setVelocity(b, { x: 0, y: 0 });
    Body.setAngularVelocity(b, 0);
    const t = this.thingOf(b);
    this.bus.emit('thing:rescued', { id: t?.id ?? String(b.id), name: t?.name ?? 'Object' });
  }

  private emitCollisions(pairs: Matter.Pair[]): void {
    for (const pr of pairs) {
      const a = pr.bodyA.parent ?? pr.bodyA;
      const b = pr.bodyB.parent ?? pr.bodyB;
      const ta = this.thingOf(a);
      const tb = this.thingOf(b);
      if (!ta && !tb) continue;
      const rv = { x: a.velocity.x - b.velocity.x, y: a.velocity.y - b.velocity.y };
      const speed = Math.hypot(rv.x, rv.y);
      const first = ta ?? tb!;
      const other = ta ? tb : undefined;
      this.bus.emit('collision:start', { a: first.id, b: other?.id ?? null, speed });
    }
  }

  /** Apply a force (N) at a point (stage px) on a body. */
  applyNewtons(b: Matter.Body, at: Vec, fN: Vec): void {
    Body.applyForce(b, at, { x: fN.x * 1e-4, y: fN.y * 1e-4 });
  }

  clear(): void {
    for (const b of this.allBodies()) if (!plugin(b).bound) this.removeBody(b);
    for (const c of Composite.allConstraints(this.engine.world)) Composite.remove(this.engine.world, c);
    this.bodyThing.clear();
    this.contacts.clear();
  }
}
