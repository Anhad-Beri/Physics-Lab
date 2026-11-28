import Matter from 'matter-js';
import { PhysicsWorld } from '../../src/physics/world';
import { GROUND_Y } from '../../src/core/units';

export const { Bodies, Body } = Matter;

export function newWorld(g = 9.81): PhysicsWorld {
  return new PhysicsWorld({ g });
}

export function ball(w: PhysicsWorld, x: number, y: number, r = 30, mass = 1): Matter.Body {
  const b = Bodies.circle(x, y, r, { restitution: 0, friction: 0, frictionAir: 0, frictionStatic: 0 });
  Body.setMass(b, mass);
  w.addBody(b);
  return b;
}

/** Step until pred() is true; returns the number of steps (or -1 after max). */
export function stepUntil(w: PhysicsWorld, pred: () => boolean, max = 6000): number {
  for (let i = 1; i <= max; i++) {
    w.step();
    if (pred()) return i;
  }
  return -1;
}

export function steps(w: PhysicsWorld, n: number): void {
  for (let i = 0; i < n; i++) w.step();
}

export const touchesGround = (b: Matter.Body): boolean => b.bounds.max.y >= GROUND_Y - 0.5;
export const speedMs = (b: Matter.Body): number => (Math.hypot(b.velocity.x, b.velocity.y) * 60) / 100;
export const within = (actual: number, expected: number, tol: number): boolean =>
  Math.abs(actual - expected) <= Math.abs(expected) * tol;
