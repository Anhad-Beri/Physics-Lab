import Matter from 'matter-js';
import { STEP_MS } from '../../core/units';
import { plugin, type ForceModel, type PhysicsWorld } from '../world';

/** Drag constant (spec 01 §3). A 10 g, 80 px feather reaches ≈ 1 m/s. */
export const AIR_K = 4e-8;
const DT2 = STEP_MS * STEP_MS;

/** Fractional velocity reduction for one step (capped at 0.9). */
export function dragFraction(widthPx: number, speedPxPerStep: number, mass: number): number {
  if (mass <= 0) return 0;
  return Math.min(0.9, (AIR_K * widthPx * speedPxPerStep * DT2) / mass);
}

/** Terminal speed (px/step) where drag balances gravity g (m/s²). */
export function terminalSpeed(widthPx: number, mass: number, g: number): number {
  const gStep = g / 36; // px/step² (g·100/3600)
  return Math.sqrt((gStep * mass) / (AIR_K * widthPx * DT2));
}

/** Custom quadratic air drag ∝ width × speed² / mass. Matter's frictionAir ignores mass, so it's never used. */
export class AirDrag implements ForceModel {
  name = 'air';
  apply(world: PhysicsWorld): void {
    if (!world.air) return;
    for (const b of world.dynamicBodies()) {
      const v = b.velocity;
      const s = Math.hypot(v.x, v.y);
      if (s < 1e-4) continue;
      const width = plugin(b).dragWidth ?? b.bounds.max.x - b.bounds.min.x;
      const f = dragFraction(width, s, b.mass);
      Matter.Body.setVelocity(b, { x: v.x * (1 - f), y: v.y * (1 - f) });
    }
  }
}
