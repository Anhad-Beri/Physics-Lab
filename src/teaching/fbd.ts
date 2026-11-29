import type Matter from 'matter-js';
import type { Thing, Vec } from '../core/types';
import { engineToG, matterToNewtons } from '../core/units';
import { mainBody } from '../equipment/base';
import { springState } from '../equipment/connectors';
import { linkEnds } from '../equipment/links';
import { dragFraction } from '../physics/forces/air';
import { plugin, type PhysicsWorld } from '../physics/world';
import type { AccelTracker } from './kinematics';

/** One force on a thing, in newtons (screen axes: +y down), acting at the centre of mass. */
export interface Force {
  kind:
    | 'gravity'
    | 'normal'
    | 'friction'
    | 'tension'
    | 'spring'
    | 'buoyancy'
    | 'air'
    | 'thrust'
    | 'net'
    | 'other';
  /** Label symbol, e.g. "mg", "N", "f", "T", "F_s". */
  sym: string;
  F: Vec;
}

export interface FbdCtx {
  world: PhysicsWorld;
  things: readonly Thing[];
  accel?: AccelTracker | null;
}

/** Extra force sources (buoyancy T112, thrusters…) register here; each returns forces on `t`. */
export const fbdProviders: ((t: Thing, ctx: FbdCtx) => Force[])[] = [];

/** Arrow scale (spec 04 §5): 6 px per N, scaled down so the longest arrow is ≤ 200 px. */
export const FBD_PX_PER_N = 6;
export const FBD_MAX_PX = 200;

export const mag = (v: Vec): number => Math.hypot(v.x, v.y);

export function fbdScale(forces: readonly Force[]): number {
  const max = Math.max(0, ...forces.map((f) => mag(f.F)));
  return max * FBD_PX_PER_N > FBD_MAX_PX ? FBD_MAX_PX / max : FBD_PX_PER_N;
}

/** Gravity vector in m/s² (screen axes). */
function gVec(world: PhysicsWorld): Vec {
  return { x: engineToG(world.engine.gravity.x), y: engineToG(world.engine.gravity.y) };
}

function pendulumTension(t: Thing, b: Matter.Body, g: Vec): Force | null {
  const c = t.constraints[0];
  if (!c?.pointA) return null;
  const pv = c.pointA;
  const dx = pv.x - b.position.x;
  const dy = pv.y - b.position.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-6) return null;
  const u = { x: dx / L, y: dy / L }; // bob → pivot
  // Radial: T + m g·u = m v²/L (v in m/s, L in m) — exact for a rigid rod.
  const vx = (b.velocity.x * 60) / 100;
  const vy = (b.velocity.y * 60) / 100;
  const T = Math.max(0, b.mass * ((vx * vx + vy * vy) / (L / 100) - (g.x * u.x + g.y * u.y)));
  return { kind: 'tension', sym: 'T', F: { x: u.x * T, y: u.y * T } };
}

/** All forces acting on a thing's main dynamic body (empty for static things and links). */
export function forcesOn(t: Thing, ctx: FbdCtx): Force[] {
  const b = mainBody(t);
  if (!b || b.isStatic) return [];
  const g = gVec(ctx.world);
  const m = b.mass;
  const out: Force[] = [];
  if (mag(g) > 1e-9) out.push({ kind: 'gravity', sym: 'mg', F: { x: m * g.x, y: m * g.y } });

  // Normal + friction from the custom contact model (spec 01 §2).
  const fi = ctx.world.friction.info.get(b.id);
  if (fi && fi.N > 0) {
    const N = matterToNewtons(fi.N);
    out.push({ kind: 'normal', sym: 'N', F: { x: fi.normal.x * N, y: fi.normal.y * N } });
    const f = { x: matterToNewtons(fi.F.x), y: matterToNewtons(fi.F.y) };
    if (mag(f) > 0.01) out.push({ kind: 'friction', sym: 'f', F: f });
  }

  if (t.type === 'pendulum') {
    const T = pendulumTension(t, b, g);
    if (T) out.push(T);
  }
  if (t.type === 'spring') {
    const { ext, dir } = springState(t);
    const k = Number(t.data.k);
    // Stretched (ext > 0) pulls the block back toward the anchor (−dir).
    const F = -k * ext;
    out.push({ kind: 'spring', sym: 'F_s', F: { x: dir.x * F, y: dir.y * F } });
  }

  // Ropes, rods and spring links attached to this thing.
  for (const l of ctx.things) {
    const e = linkEnds(l);
    if (!e || e.tension < 0.01) continue;
    const mine = e.a.id === t.id ? e.a : e.b.id === t.id ? e.b : null;
    if (!mine) continue;
    const other = mine === e.a ? e.b : e.a;
    const dx = other.p.x - mine.p.x;
    const dy = other.p.y - mine.p.y;
    const L = Math.hypot(dx, dy) || 1;
    out.push({
      kind: l.type === 'springLink' ? 'spring' : 'tension',
      sym: l.type === 'springLink' ? 'F_s' : 'T',
      F: { x: (dx / L) * e.tension, y: (dy / L) * e.tension },
    });
  }

  if (ctx.world.air) {
    const s = Math.hypot(b.velocity.x, b.velocity.y);
    if (s > 1e-3) {
      const width = plugin(b).dragWidth ?? b.bounds.max.x - b.bounds.min.x;
      // Δv per step (m/s) / dt → force in N.
      const F = m * ((s * dragFraction(width, s, m) * 60) / 100) * 60;
      if (F > 0.01)
        out.push({
          kind: 'air',
          sym: 'F_air',
          F: { x: (-b.velocity.x / s) * F, y: (-b.velocity.y / s) * F },
        });
    }
  }

  for (const p of fbdProviders) out.push(...p(t, ctx));
  return out;
}

/** Net force = m·a from the measured (smoothed) acceleration, or null until known. */
export function netForce(t: Thing, accel: AccelTracker | null | undefined): Force | null {
  const b = mainBody(t);
  if (!b || b.isStatic || !accel) return null;
  const i = t.bodies.indexOf(b);
  const a = accel.accel(`${t.id}#${i}`);
  if (!a) return null;
  return { kind: 'net', sym: 'F_net', F: { x: b.mass * a.ax, y: b.mass * a.ay } };
}
