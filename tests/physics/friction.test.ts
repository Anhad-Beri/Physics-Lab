import { describe, it, expect } from 'vitest';
import { Lab } from '../../src/sim/lab';
import '../../src/equipment';
import Matter from 'matter-js';
import { newWorld, steps } from './helpers';
import type { PhysicsWorld } from '../../src/physics/world';

const { Bodies, Body } = Matter;

/** Static ramp (angle in degrees, right side lower) through (cx, cy). */
function ramp(w: PhysicsWorld, deg: number, mu: number, cx = 800, cy = 450, len = 1500) {
  const a = (deg * Math.PI) / 180;
  const r = Bodies.rectangle(cx, cy, len, 18, { isStatic: true, angle: a });
  w.setSurface(r, mu);
  w.addBody(r);
  const along = { x: Math.cos(a), y: Math.sin(a) };
  const normal = { x: Math.sin(a), y: -Math.cos(a) };
  const at = (s: number, h: number) => ({
    x: cx + along.x * s + normal.x * h,
    y: cy + along.y * s + normal.y * h,
  });
  return { r, along, normal, at, a };
}

const vAlong = (b: Matter.Body, u: { x: number; y: number }) => b.velocity.x * u.x + b.velocity.y * u.y;
const toMs = (pxPerStep: number) => (pxPerStep * 60) / 100;

function measureAccel(
  w: PhysicsWorld,
  b: Matter.Body,
  u: { x: number; y: number },
  t1 = 20,
  t2 = 70,
): number {
  steps(w, t1);
  const v1 = toMs(vAlong(b, u));
  steps(w, t2 - t1);
  const v2 = toMs(vAlong(b, u));
  return (v2 - v1) / ((t2 - t1) / 60);
}

describe('custom Coulomb surface friction', () => {
  it('incline kinetic: a = g(sinθ − μcosθ), θ = 30°, μ = 0.2 (10%)', () => {
    const w = newWorld();
    const R = ramp(w, 30, 0.2, 800, 450);
    const p = R.at(-500, 9 + 20 + 0.5);
    const box = Bodies.rectangle(p.x, p.y, 40, 40, { angle: R.a, friction: 0, restitution: 0 });
    Body.setMass(box, 2);
    w.addBody(box);
    const a = measureAccel(w, box, R.along);
    const th = Math.PI / 6;
    const expected = 9.81 * (Math.sin(th) - 0.2 * Math.cos(th));
    expect(Math.abs(a - expected) / expected).toBeLessThan(0.1);
  });

  it('incline kinetic is mass independent', () => {
    const accel = (m: number) => {
      const w = newWorld();
      const R = ramp(w, 30, 0.3);
      const p = R.at(-500, 29.5);
      const box = Bodies.rectangle(p.x, p.y, 40, 40, { angle: R.a, friction: 0, restitution: 0 });
      Body.setMass(box, m);
      w.addBody(box);
      return measureAccel(w, box, R.along);
    };
    expect(Math.abs(accel(1) - accel(10))).toBeLessThan(0.15);
  });

  it('incline static: θ = 20°, μ = 0.5 holds (< 2 px over 2 s)', () => {
    const w = newWorld();
    const R = ramp(w, 20, 0.5);
    const p = R.at(0, 29.5);
    const box = Bodies.rectangle(p.x, p.y, 40, 40, { angle: R.a, friction: 0, restitution: 0 });
    Body.setMass(box, 2);
    w.addBody(box);
    steps(w, 15); // settle onto the surface
    const start = { ...box.position };
    steps(w, 120);
    expect(Math.hypot(box.position.x - start.x, box.position.y - start.y)).toBeLessThan(2);
  });

  it('rolling disc: a = (2/3)·g·sinθ, θ = 20°, μ = 0.8 (15%)', () => {
    const w = newWorld();
    const R = ramp(w, 20, 0.8);
    const p = R.at(-550, 9 + 30 + 0.5);
    const disc = Bodies.circle(p.x, p.y, 30, { friction: 0, restitution: 0 }, 48);
    Body.setMass(disc, 1);
    w.addBody(disc);
    const a = measureAccel(w, disc, R.along);
    const expected = (2 / 3) * 9.81 * Math.sin((20 * Math.PI) / 180);
    expect(Math.abs(a - expected) / expected).toBeLessThan(0.15);
    expect(Math.abs(disc.angularVelocity)).toBeGreaterThan(0.01);
  });

  it('no stick: a ball on a 10° slope with μ = 0.3 rolls', () => {
    const w = newWorld();
    const R = ramp(w, 10, 0.3);
    const p = R.at(-300, 9 + 30 + 0.5);
    const b = Bodies.circle(p.x, p.y, 30, { friction: 0, restitution: 0 });
    Body.setMass(b, 1);
    w.addBody(b);
    steps(w, 10);
    const s0 = { ...b.position };
    steps(w, 90);
    const moved = (b.position.x - s0.x) * R.along.x + (b.position.y - s0.y) * R.along.y;
    expect(moved).toBeGreaterThan(30);
  });

  it('a box sliding on the ground slows at μg', () => {
    const w = newWorld();
    w.setSurface(w.ground, 0.4);
    const box = Bodies.rectangle(300, 840, 40, 40, { friction: 0, restitution: 0 });
    Body.setMass(box, 1);
    w.addBody(box);
    steps(w, 5);
    Body.setVelocity(box, { x: 10, y: 0 }); // 6 m/s
    steps(w, 3);
    const v1 = toMs(box.velocity.x);
    steps(w, 30);
    const v2 = toMs(box.velocity.x);
    const a = (v1 - v2) / 0.5;
    expect(Math.abs(a - 0.4 * 9.81) / (0.4 * 9.81)).toBeLessThan(0.1);
  });
});

describe('balls dropped straight down stay put (polygon-circle impact artefact)', () => {
  it.each(['ball', 'tennisball', 'bowling', 'basketball'])(
    '%s dropped 3.6 m onto flat ground: no roll-away',
    (type) => {
      const lab = new Lab();
      const t = lab.add(type, { x: 800, y: 500 }, {});
      for (let i = 0; i < 300; i++) lab.step();
      const b = t.bodies[0];
      expect(Math.abs(b.position.x - 800)).toBeLessThan(1);
      expect((Math.abs(b.velocity.x) * 60) / 100).toBeLessThan(0.01); // m/s
    },
  );
});
