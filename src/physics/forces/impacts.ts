import Matter from 'matter-js';

const { Body } = Matter;

interface Impact {
  a: Matter.Body;
  b: Matter.Body;
  n: Matter.Vector;
  ua: number;
  ub: number;
  e: number;
}

/**
 * Below this closing speed (px/step) contacts count as resting, not impacts: at least 1 px/step and
 * 3× the speed gravity adds in one step (resting bodies re-touch with ≈ 2× that every other step).
 */
export function minClosing(g: number): number {
  return Math.max(1, 3 * (Math.abs(g) / 10) * 0.001 * (1000 / 60) ** 2);
}

/**
 * Correct restitution for impacts between two dynamic bodies.
 *
 * Matter solves face-to-face contacts (two contact points, iterated, warm-started) with far less
 * bounce than its restitution says: a 1 kg box hitting a 3 kg box with e = 1 keeps only ~40% of the
 * kinetic energy. At `collisionStart` (before Matter resolves) we record the normal velocities. After
 * the step we set the normal components to the ideal 1-D result
 *   ua' = (ma·ua + mb·ub + mb·e·(ub − ua)) / (ma + mb)   (and symmetric for b)
 * and keep Matter's tangential components. Momentum is conserved exactly. Spin is left to Matter.
 */
export class ImpactRestitution {
  readonly name = 'impacts';
  private pending: Impact[] = [];

  /** Call from the engine's collisionStart handler. */
  record(pairs: Matter.Pair[], g = 9.81): void {
    const min = minClosing(g);
    for (const p of pairs) {
      if (!p.isActive || p.isSensor) continue;
      const a = p.bodyA.parent;
      const b = p.bodyB.parent;
      if (a.isStatic || b.isStatic || a === b) continue;
      const n = p.collision.normal;
      const ua = a.velocity.x * n.x + a.velocity.y * n.y;
      const ub = b.velocity.x * n.x + b.velocity.y * n.y;
      // Closing along n: B ahead of A means (ua − ub) > 0 when approaching.
      const d = (b.position.x - a.position.x) * n.x + (b.position.y - a.position.y) * n.y;
      const closing = (ua - ub) * Math.sign(d || 1);
      if (closing < min) continue;
      this.pending.push({ a, b, n: { x: n.x, y: n.y }, ua, ub, e: Math.max(a.restitution, b.restitution) });
    }
  }

  /** Call after Engine.update. */
  apply(): void {
    const list = this.pending;
    this.pending = [];
    for (const im of list) {
      const { a, b, n, ua, ub, e } = im;
      const ma = a.mass;
      const mb = b.mass;
      if (!(ma > 0 && mb > 0) || !Number.isFinite(ma + mb)) continue;
      const ia = (ma * ua + mb * ub + mb * e * (ub - ua)) / (ma + mb);
      const ib = (ma * ua + mb * ub + ma * e * (ua - ub)) / (ma + mb);
      const set = (body: Matter.Body, target: number) => {
        const cur = body.velocity.x * n.x + body.velocity.y * n.y;
        const dv = target - cur;
        Body.setVelocity(body, { x: body.velocity.x + dv * n.x, y: body.velocity.y + dv * n.y });
      };
      set(a, ia);
      set(b, ib);
    }
  }
}
