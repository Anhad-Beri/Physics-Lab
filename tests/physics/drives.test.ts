import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { discInertia } from '../../src/equipment/drives';

const vx = (b: { velocity: { x: number } }) => (b.velocity.x * 60) / 100;

describe('conveyor belt (spec 01 §5.4)', () => {
  for (const v of [2, -3]) {
    it(`a box on a ${v} m/s belt reaches belt speed within 10 %`, () => {
      const lab = new Lab();
      lab.add('conveyor', { x: 800, y: 600 }, { v, length: 12 });
      const box = lab.add('box', { x: 800, y: 600 - 10 - 32 - 1 }, { mass: 2 });
      lab.steps(120);
      const b = box.bodies[0];
      expect(Math.abs(vx(b) - v) / Math.abs(v)).toBeLessThan(0.1);
    });
  }

  it('a still belt is an ordinary surface', () => {
    const lab = new Lab();
    lab.add('conveyor', { x: 800, y: 600 }, { v: 0 });
    const box = lab.add('box', { x: 800, y: 600 - 10 - 32 - 1 }, {});
    lab.steps(60);
    expect(Math.abs(vx(box.bodies[0]))).toBeLessThan(0.01);
  });
});

describe('motor wheel (spec 01 §5.4)', () => {
  it('constant ω mode spins at the target and stays pinned', () => {
    const lab = new Lab();
    const m = lab.add('motor', { x: 800, y: 500 }, { omega: 3 });
    lab.steps(60);
    const b = m.bodies[0];
    expect(b.angularVelocity * 60).toBeCloseTo(3, 3);
    expect(Math.hypot(b.position.x - 800, b.position.y - 500)).toBeLessThan(0.5);
  });

  it('constant torque: α = τ/I with I = ½mr² (5 %)', () => {
    const lab = new Lab();
    const m = lab.add('motor', { x: 800, y: 500 }, { mode: 'torque', torque: 2, mass: 5 });
    lab.steps(2);
    const w0 = m.bodies[0].angularVelocity * 60;
    lab.steps(60);
    const alpha = m.bodies[0].angularVelocity * 60 - w0;
    const exp = 2 / discInertia(5);
    expect(exp).toBeCloseTo(3.2, 3);
    expect(Math.abs(alpha - exp) / exp).toBeLessThan(0.05);
  });

  it('a ball resting on top of a clockwise wheel is dragged to the right', () => {
    const lab = new Lab();
    lab.add('motor', { x: 800, y: 600 }, { omega: 4 });
    const ball = lab.add('ball', { x: 800, y: 600 - 50 - 30 - 1 }, { size: 1 });
    lab.steps(10);
    expect(ball.bodies[0].velocity.x).toBeGreaterThan(0.05);
  });

  it('both serialize', () => {
    const lab = new Lab();
    lab.add('motor', { x: 300, y: 400 }, { mode: 'torque', torque: -1 });
    lab.add('conveyor', { x: 900, y: 600 }, { v: -1.5 });
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
