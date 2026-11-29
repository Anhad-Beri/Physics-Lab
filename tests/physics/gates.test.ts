import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { crossing } from '../../src/teaching/gates';
import { gateRuntime } from '../../src/equipment/measureThings';
import { getDef } from '../../src/equipment/registry';
import { testRc } from '../fixtures/rc';

describe('speed gates (spec 04 §9)', () => {
  it('segment crossing fraction', () => {
    expect(crossing({ x: 0, y: 0 }, { x: 0, y: 10 }, { x: -5, y: 4 }, { x: 5, y: 4 })).toBeCloseTo(0.4, 9);
    expect(crossing({ x: 0, y: 0 }, { x: 0, y: 3 }, { x: -5, y: 4 }, { x: 5, y: 4 })).toBeNull();
    expect(crossing({ x: 9, y: 0 }, { x: 9, y: 10 }, { x: -5, y: 4 }, { x: 5, y: 4 })).toBeNull();
  });

  it('a free-fall crossing reads √(2gh) ± 3%; two gates give Δt and the average speed', () => {
    const lab = new Lab();
    const ball = lab.add('ball', { x: 800, y: 100 }, {});
    const y0 = ball.bodies[0].position.y;
    // Gates 1.5 m and 4 m below the start (centre crossings).
    const g1 = lab.add('gate', { x: 0, y: 0 }, { a: { x: 740, y: y0 + 150 }, b: { x: 860, y: y0 + 150 } });
    const g2 = lab.add('gate', { x: 0, y: 0 }, { a: { x: 740, y: y0 + 400 }, b: { x: 860, y: y0 + 400 } });
    lab.steps(70);
    const r1 = gateRuntime(g1).readings;
    const r2 = gateRuntime(g2).readings;
    expect(r1).toHaveLength(1);
    expect(r2).toHaveLength(1);
    const v1 = Math.sqrt(2 * 9.81 * 1.5);
    const v2 = Math.sqrt(2 * 9.81 * 4);
    expect(Math.abs(r1[0].v - v1) / v1).toBeLessThan(0.03);
    expect(Math.abs(r2[0].v - v2) / v2).toBeLessThan(0.03);
    // Crossing times: t = √(2h/g).
    expect(Math.abs(r1[0].t - Math.sqrt(3 / 9.81)) / Math.sqrt(3 / 9.81)).toBeLessThan(0.03);
    const pair = gateRuntime(g2).pair!;
    const dt = Math.sqrt(8 / 9.81) - Math.sqrt(3 / 9.81);
    expect(Math.abs(pair.dt - dt) / dt).toBeLessThan(0.03);
    expect(Math.abs(pair.vAvg - 2.5 / dt) / (2.5 / dt)).toBeLessThan(0.03);
    expect(getDef('gate')!.readout!(g2, testRc()).at(-1)).toMatch(/^Δt = 0\.\d{3} s · v̄ = \d\.\d\d m\/s$/);
  });

  it('keeps the last 3 readings; teleports are not crossings', () => {
    const lab = new Lab();
    const g = lab.add('gate', { x: 0, y: 0 }, { a: { x: 700, y: 500 }, b: { x: 900, y: 500 } });
    const ball = lab.add('ball', { x: 800, y: 300 }, {});
    lab.steps(2);
    // Teleport across the gate: ignored.
    Matter.Body.setPosition(ball.bodies[0], { x: 800, y: 700 });
    lab.steps(1);
    expect(gateRuntime(g).readings).toHaveLength(0);
    for (let k = 0; k < 4; k++) {
      Matter.Body.setPosition(ball.bodies[0], { x: 800, y: 440 });
      Matter.Body.setVelocity(ball.bodies[0], { x: 0, y: 0 });
      lab.steps(40);
    }
    expect(gateRuntime(g).readings).toHaveLength(3);
  });
});
