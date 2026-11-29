import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { EnergyLedger, mechanical } from '../../src/teaching/energyBars';

const total = (m: { KE: number; PEg: number; PEs: number }) => m.KE + m.PEg + m.PEs;

describe('energy bars (spec 04 §7)', () => {
  it('a pendulum with no air keeps total mechanical energy within 3% over 10 s', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 150 }, { angle: 40, mass: 1, length: 2.5 });
    lab.steps(1);
    const E0 = total(mechanical(lab.things, p, 9.81));
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      lab.steps(1);
      worst = Math.max(worst, Math.abs(total(mechanical(lab.things, p, 9.81)) - E0) / E0);
    }
    expect(worst).toBeLessThan(0.03);
  });

  it('mass on a spring trades KE, PE_g and PE_s with a constant total (3%)', () => {
    const lab = new Lab();
    const s = lab.add('spring', { x: 600, y: 100 }, { mass: 1, k: 20, stretch: 0.8 });
    lab.steps(1);
    const E0 = total(mechanical(lab.things, s, 9.81));
    let worst = 0;
    let maxPEs = 0;
    for (let i = 0; i < 300; i++) {
      lab.steps(1);
      const m = mechanical(lab.things, s, 9.81);
      maxPEs = Math.max(maxPEs, m.PEs);
      worst = Math.max(worst, Math.abs(total(m) - E0) / E0);
    }
    expect(maxPEs).toBeGreaterThan(1);
    expect(worst).toBeLessThan(0.03);
  });

  it('thermal grows as friction stops a sliding box; the total stays put (5%)', () => {
    const lab = new Lab();
    const box = lab.add('box', { x: 300, y: 830 }, { mass: 2, material: 'rubber' });
    lab.steps(20);
    const ledger = new EnergyLedger();
    Matter.Body.setVelocity(box.bodies[0], { x: 8, y: 0 });
    const first = ledger.update(mechanical(lab.things, box, 9.81), false);
    expect(first.thermal).toBe(0);
    let last = first;
    for (let i = 0; i < 120; i++) {
      lab.steps(1);
      last = ledger.update(mechanical(lab.things, box, 9.81), false);
    }
    expect(last.KE).toBeLessThan(0.01);
    expect(last.thermal).toBeGreaterThan(first.KE * 0.9);
    expect(Math.abs(last.total - first.total) / first.total).toBeLessThan(0.05);
  });
});

describe('pendulum integrator (no energy bleed, still interactive)', () => {
  it('swing energy (above the lowest point) stays within 3% over 10 s', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 150 }, { angle: 40, mass: 1, length: 2.5 });
    const b = p.bodies[0];
    const lowest = 150 + 250;
    const swing = () => {
      const v = (Math.hypot(b.velocity.x, b.velocity.y) * 60) / 100;
      return 0.5 * v * v + 9.81 * ((lowest - b.position.y) / 100);
    };
    const E0 = 9.81 * 2.5 * (1 - Math.cos((40 * Math.PI) / 180));
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      lab.steps(1);
      worst = Math.max(worst, Math.abs(swing() - E0) / E0);
    }
    expect(worst).toBeLessThan(0.03);
  });

  it('a ball thrown at the bob knocks it; moving the bob by hand resyncs', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 150 }, { angle: 0, mass: 0.5, length: 2 });
    const b = p.bodies[0];
    lab.steps(5);
    const ball = lab.add('ball', { x: 600, y: 350 }, { mass: 2 });
    lab.world.engine.gravity.y = 0;
    Matter.Body.setVelocity(ball.bodies[0], { x: 10, y: 0 });
    lab.steps(40);
    lab.world.engine.gravity.y = 0.981;
    expect(b.position.x).toBeGreaterThan(830);
    // Rod length kept.
    expect(Math.hypot(b.position.x - 800, b.position.y - 150)).toBeCloseTo(200, 0);
    // External move (grab): the bob continues from where it was put.
    Matter.Body.setPosition(b, { x: 800 + 200 * Math.sin(0.5), y: 150 + 200 * Math.cos(0.5) });
    Matter.Body.setVelocity(b, { x: 0, y: 0 });
    lab.world.removeBody(ball.bodies[0]);
    lab.steps(1);
    expect(Math.abs(Math.atan2(b.position.x - 800, b.position.y - 150) - 0.5)).toBeLessThan(0.02);
  });
});
