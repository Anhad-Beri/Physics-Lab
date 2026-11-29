import type Matter from 'matter-js';
import type { Vec } from '../core/types';

/**
 * Matter's `velocity` is the displacement over the step just taken, i.e. the velocity half a step ago.
 * KE from it reads low (≈ 2% in a fast free fall). `velocityNow` extrapolates half a step:
 * v(t) ≈ v + (v − v_prev)/2, which is exact for constant acceleration and 0 for a body at rest.
 */
interface Hist {
  prev: Vec;
  /** Velocity as left by the last step: if it changed since (throw, prop edit) we fall back to raw. */
  after: Vec;
}
const hist = new WeakMap<Matter.Body, Hist>();

/** Call at the start of each fixed step for every dynamic body. */
export function recordBefore(b: Matter.Body): void {
  const h = hist.get(b);
  const v = { x: b.velocity.x, y: b.velocity.y };
  if (h) {
    h.prev = v;
  } else hist.set(b, { prev: v, after: { x: NaN, y: NaN } });
}

/** Call at the end of each fixed step for every dynamic body. */
export function recordAfter(b: Matter.Body): void {
  const h = hist.get(b);
  if (h) h.after = { x: b.velocity.x, y: b.velocity.y };
}

/** Best estimate of the current velocity (px/step). */
export function velocityNow(b: Matter.Body): Vec {
  const v = b.velocity;
  const h = hist.get(b);
  if (b.isStatic || !h || h.after.x !== v.x || h.after.y !== v.y) return { x: v.x, y: v.y };
  return { x: v.x + (v.x - h.prev.x) / 2, y: v.y + (v.y - h.prev.y) / 2 };
}
