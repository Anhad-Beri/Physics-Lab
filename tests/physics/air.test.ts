import { describe, it, expect, vi } from 'vitest';
import Matter from 'matter-js';
import { newWorld, ball, steps, stepUntil, touchesGround, speedMs } from './helpers';
import { GROUND_Y, SPEED_CAP } from '../../src/core/units';
import { dragFraction, terminalSpeed } from '../../src/physics/forces/air';

const { Bodies, Body } = Matter;

describe('air drag', () => {
  it('feather (10 g, 80 px) terminal speed 0.7–1.3 m/s', () => {
    const w = newWorld();
    w.air = true;
    const f = Bodies.rectangle(800, 100, 80, 14, { restitution: 0 });
    Body.setMass(f, 0.01);
    Body.setInertia(f, Infinity); // keep it flat for a clean reading
    w.addBody(f);
    steps(w, 120);
    const v = speedMs(f);
    expect(v).toBeGreaterThan(0.7);
    expect(v).toBeLessThan(1.3);
    expect((terminalSpeed(80, 0.01, 9.81) * 60) / 100).toBeCloseTo(v, 1);
  });

  it('bowling ball 3 m drop time within 5% of vacuum', () => {
    const time = (air: boolean) => {
      const w = newWorld();
      w.air = air;
      const b = ball(w, 800, GROUND_Y - 300 - 38, 38, 7);
      return stepUntil(w, () => touchesGround(b));
    };
    const vac = time(false);
    const air = time(true);
    expect(Math.abs(air - vac) / vac).toBeLessThan(0.05);
  });

  it('drag fraction is capped at 0.9 and zero without speed', () => {
    expect(dragFraction(1000, 1000, 0.001)).toBe(0.9);
    expect(dragFraction(80, 0, 1)).toBe(0);
  });

  it('no drag when air is off', () => {
    const w = newWorld();
    const b = ball(w, 800, 100, 10, 0.01);
    steps(w, 30);
    expect(speedMs(b)).toBeCloseTo(9.81 * 0.5, 0);
  });
});

describe('speed cap and rescue', () => {
  it('caps speed at 45 px/step', () => {
    const w = newWorld(0);
    const b = ball(w, 800, 400, 10, 1);
    Body.setVelocity(b, { x: 200, y: 0 });
    w.step();
    expect(Math.hypot(b.velocity.x, b.velocity.y)).toBeLessThanOrEqual(SPEED_CAP + 1e-9);
  });

  it('rescues bodies that leave the stage and emits an event', () => {
    const w = newWorld();
    const h = vi.fn();
    w.bus.on('thing:rescued', h);
    const b = ball(w, 800, 400, 10, 1);
    Body.setPosition(b, { x: -500, y: 400 });
    w.step();
    expect(h).toHaveBeenCalledTimes(1);
    expect(b.position.x).toBeGreaterThan(0);
    expect(b.position.y).toBeLessThan(GROUND_Y);
    expect(Math.hypot(b.velocity.x, b.velocity.y)).toBe(0);
  });

  it('rescues NaN bodies', () => {
    const w = newWorld();
    const b = ball(w, 800, 400, 10, 1);
    Body.setPosition(b, { x: NaN, y: NaN });
    w.step();
    expect(Number.isFinite(b.position.x)).toBe(true);
  });
});
