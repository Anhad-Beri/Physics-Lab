import Matter from 'matter-js';
import type { Vec } from '../core/types';
import { plugin, type PhysicsWorld } from './world';

/** A contact between a dynamic body and a static surface, as seen from the body. */
export interface SurfaceContact {
  body: Matter.Body;
  surface: Matter.Body;
  /** Unit normal pointing out of the surface toward the body. */
  normal: Vec;
  points: Vec[];
  mu: number;
}

/** Contacts between two dynamic bodies (for FBD normal forces and stacking). */
export interface BodyContact {
  a: Matter.Body;
  b: Matter.Body;
  /** Unit normal from a toward b. */
  normal: Vec;
  points: Vec[];
}

const root = (b: Matter.Body): Matter.Body => b.parent ?? b;

/**
 * Collects contacts during Matter's collision events. Contacts recorded during step k are used by the
 * force models of step k + 1 (they run before Engine.update).
 */
export class ContactTracker {
  /** Contacts available to force models in the current step. */
  surface = new Map<number, SurfaceContact[]>();
  pairs: BodyContact[] = [];
  private recSurface = new Map<number, SurfaceContact[]>();
  private recPairs: BodyContact[] = [];

  constructor(private world: PhysicsWorld) {}

  beginStep(): void {
    this.surface = this.recSurface;
    this.pairs = this.recPairs;
    this.recSurface = new Map();
    this.recPairs = [];
  }

  record(pairs: Matter.Pair[]): void {
    for (const pr of pairs) {
      if (!pr.isActive || pr.isSensor) continue;
      const A = root(pr.bodyA);
      const B = root(pr.bodyB);
      const n = pr.collision.normal;
      const pts = pr.activeContacts.map((c) => ({ x: c.vertex.x, y: c.vertex.y }));
      if (pts.length === 0) continue;
      if (A.isStatic !== B.isStatic) {
        const S = A.isStatic ? A : B;
        const D = A.isStatic ? B : A;
        // Orient the normal out of the surface toward the dynamic body. Use the colliding *part* of the
        // surface: a compound track's centroid can sit on the wrong side (inside a U).
        const Sp = A.isStatic ? pr.bodyA : pr.bodyB;
        const toD = { x: D.position.x - Sp.position.x, y: D.position.y - Sp.position.y };
        const s = n.x * toD.x + n.y * toD.y >= 0 ? 1 : -1;
        const normal = { x: n.x * s, y: n.y * s };
        const mu = plugin(S).mu ?? 0;
        const list = this.recSurface.get(D.id) ?? [];
        // Matter may report the same pair in start + active; keep one per surface.
        const existing = list.findIndex((c) => c.surface === S);
        const entry: SurfaceContact = { body: D, surface: S, normal, points: pts, mu };
        if (existing >= 0) list[existing] = entry;
        else list.push(entry);
        this.recSurface.set(D.id, list);
      } else if (!A.isStatic && !B.isStatic) {
        const toB = { x: B.position.x - A.position.x, y: B.position.y - A.position.y };
        const s = n.x * toB.x + n.y * toB.y >= 0 ? 1 : -1;
        this.recPairs.push({ a: A, b: B, normal: { x: n.x * s, y: n.y * s }, points: pts });
      }
    }
  }

  /** Body-body contacts recorded during the step that just ran. */
  get pending(): BodyContact[] {
    return this.recPairs;
  }

  pendingSurface(id: number): boolean {
    return (this.recSurface.get(id)?.length ?? 0) > 0;
  }

  forget(b: Matter.Body): void {
    this.surface.delete(b.id);
    this.recSurface.delete(b.id);
  }

  clear(): void {
    this.surface.clear();
    this.recSurface.clear();
    this.pairs = [];
    this.recPairs = [];
  }

  /** Is the body touching any static surface (as of the last step)? */
  onSurface(b: Matter.Body): boolean {
    return (this.recSurface.get(b.id)?.length ?? 0) > 0 || (this.surface.get(b.id)?.length ?? 0) > 0;
  }

  get worldRef(): PhysicsWorld {
    return this.world;
  }
}
