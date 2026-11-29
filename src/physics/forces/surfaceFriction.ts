import Matter from 'matter-js';
import type { Vec } from '../../core/types';
import { STEP_MS } from '../../core/units';
import { plugin, type ForceModel, type PhysicsWorld } from '../world';

const { Body } = Matter;
const DT2 = STEP_MS * STEP_MS;

interface BodyHistory {
  prevV: Vec;
  /** Smoothed acceleration along the main contact normal (px/step²). */
  an: number[];
}

/** Last computed friction info, for FBDs and readouts (per body id). */
export interface FrictionInfo {
  normal: Vec;
  /** Normal force magnitude in Matter force units. */
  N: number;
  /** Friction force vector in Matter force units. */
  F: Vec;
  static: boolean;
  point: Vec;
  surfaceId: number;
}

/**
 * Custom Coulomb friction for contacts with static surfaces (spec 01 §2).
 * Matter's own friction on static surfaces is 0. Per contact:
 *  - N = m·max(0, g·(−n) + a_n), a_n = measured normal acceleration (smoothed over 3 steps)
 *  - static if the impulse needed to stop the contact point fits in μN, else kinetic −sign(v_t)·μN
 *  - applied at the contact point so discs roll (effective mass includes rotation).
 */
export class SurfaceFriction implements ForceModel {
  name = 'surfaceFriction';
  private hist = new Map<number, BodyHistory>();
  info = new Map<number, FrictionInfo>();
  /** Circles on surfaces: ω predicted from torques (Matter's polygon vertex contacts drain spin). */
  private spin = new Map<number, { b: Matter.Body; omega: number }>();
  /** Material μ of dynamic bodies; the pair uses min(μ_surface, μ_body). */
  bodyMu: (b: Matter.Body) => number = (b) => plugin(b).mu ?? 1;

  apply(world: PhysicsWorld): void {
    this.info.clear();
    const gy = world.engine.gravity.y * world.engine.gravity.scale * DT2; // px/step²
    const gx = world.engine.gravity.x * world.engine.gravity.scale * DT2;
    const seen = new Set<number>();
    for (const [id, contacts] of world.contacts.surface) {
      if (contacts.length === 0) continue;
      const b = contacts[0].body;
      if (b.isStatic || plugin(b).noSurfaceFriction) continue;
      seen.add(id);
      const h = this.history(b);
      // Measured acceleration over the last step (px/step²).
      const ax = b.velocity.x - h.prevV.x;
      const ay = b.velocity.y - h.prevV.y;
      for (const c of contacts) {
        const n = c.normal;
        const t = { x: -n.y, y: n.x };
        const muPair = Math.min(c.mu, this.bodyMu(b));
        // Gravity component into the surface (positive when pressing).
        const gIn = -(gx * n.x + gy * n.y);
        // Acceleration along n (away from surface) caused by the contact.
        const anRaw = ax * n.x + ay * n.y;
        h.an.push(anRaw);
        if (h.an.length > 3) h.an.shift();
        let an = h.an.reduce((s, x) => s + x, 0) / h.an.length;
        // Bounces produce spikes; keep the estimate sane.
        an = Math.max(-Math.abs(gIn), Math.min(an, 4 * (Math.abs(gy) + Math.abs(gx)) + 0.05));
        const nPerMass = Math.max(0, gIn + an); // px/step²
        if (nPerMass <= 0 || muPair <= 0) continue;
        const N = b.mass * nPerMass; // "mass·px/step²" (impulse per step)
        // Circles: one exact rolling contact below the centre. Polygons resting on a face (2+ points):
        // rotation is held by the normal contacts, so hold/slide the body as a whole at its centre.
        const radius = (b as Matter.Body & { circleRadius?: number }).circleRadius;
        const face = !radius && c.points.length >= 2;
        const pts = radius
          ? [{ x: b.position.x - n.x * radius, y: b.position.y - n.y * radius }]
          : face
            ? [{ x: b.position.x, y: b.position.y }]
            : c.points;
        const share = 1 / pts.length;
        const belt = plugin(c.surface).beltSpeed ?? 0;
        // Driving tangential acceleration from gravity and forces already applied this step.
        const fx = b.force.x * DT2;
        const fy = b.force.y * DT2;
        const driveT = gx * t.x + gy * t.y + (fx * t.x + fy * t.y) / b.mass;
        let totalF = { x: 0, y: 0 };
        let isStatic = true;
        for (const p of pts) {
          const r = { x: p.x - b.position.x, y: p.y - b.position.y };
          // Velocity of the contact point: v + ω × r.
          const vp = { x: b.velocity.x - b.angularVelocity * r.y, y: b.velocity.y + b.angularVelocity * r.x };
          const vt = vp.x * t.x + vp.y * t.y - belt;
          const rxt = r.x * t.y - r.y * t.x;
          const invI = Number.isFinite(b.inertia) && b.inertia > 0 ? 1 / b.inertia : 0;
          const k = face ? 1 / b.mass : 1 / b.mass + rxt * rxt * invI;
          // Impulse (mass·px/step) that would bring the contact point to rest this step.
          const predicted = vt + driveT;
          const jStop = (-predicted / k) * share;
          const jMax = muPair * N * share;
          let j: number;
          if (Math.abs(jStop) <= jMax) {
            j = jStop;
          } else {
            j = -Math.sign(predicted) * jMax;
            isStatic = false;
          }
          const f = { x: (j * t.x) / DT2, y: (j * t.y) / DT2 };
          Body.applyForce(b, p, f);
          totalF = { x: totalF.x + f.x, y: totalF.y + f.y };
        }
        this.info.set(id, {
          normal: n,
          N: N / DT2,
          F: totalF,
          static: isStatic,
          point: c.points[0],
          surfaceId: c.surface.id,
        });
      }
    }
    // Predict circle spin from the torques of this step (friction + anything else applied). Every
    // dynamic circle, not only those already resting: the first impact on a vertex of the polygon
    // would otherwise give a ball dropped straight down a spin, and it would roll away.
    this.spin.clear();
    for (const b of world.dynamicBodies()) {
      const radius = (b as Matter.Body & { circleRadius?: number }).circleRadius;
      if (!radius || !Number.isFinite(b.inertia) || plugin(b).noSurfaceFriction) continue;
      this.spin.set(b.id, { b, omega: b.angularVelocity + (b.torque / b.inertia) * DT2 });
    }
    // Update velocity history for all dynamic bodies (cheap).
    for (const b of world.dynamicBodies()) {
      const h = this.history(b);
      h.prevV = { x: b.velocity.x, y: b.velocity.y };
      if (!seen.has(b.id)) h.an.length = 0;
    }
  }

  /**
   * After Matter's solver: a polygonal circle loses spin at every vertex contact (inelastic impacts),
   * which a real disc wouldn't. Restore the predicted ω unless the circle touched another dynamic body.
   */
  post(world: PhysicsWorld): void {
    if (this.spin.size === 0) return;
    const touching = new Set<number>();
    for (const p of world.contacts.pending) {
      touching.add(p.a.id);
      touching.add(p.b.id);
    }
    for (const [id, s] of this.spin) {
      if (touching.has(id) || !world.contacts.pendingSurface(id)) continue;
      Body.setAngularVelocity(s.b, s.omega);
    }
  }

  private history(b: Matter.Body): BodyHistory {
    let h = this.hist.get(b.id);
    if (!h) {
      h = { prevV: { x: b.velocity.x, y: b.velocity.y }, an: [] };
      this.hist.set(b.id, h);
    }
    return h;
  }

  forget(b: Matter.Body): void {
    this.hist.delete(b.id);
  }
}
