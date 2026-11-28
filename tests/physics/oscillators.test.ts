import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { mainBody } from '../../src/equipment/base';
import { pendulumPeriod, springPeriod, springState } from '../../src/equipment/connectors';
import { testRc } from '../fixtures/rc';

/** Period from successive upward zero crossings of f() (in steps → s). */
function measurePeriod(lab: Lab, f: () => number, maxSteps = 2400): number {
  const crossings: number[] = [];
  let prev = f();
  for (let i = 1; i < maxSteps && crossings.length < 4; i++) {
    lab.step();
    const v = f();
    if (prev < 0 && v >= 0) crossings.push(i - 1 + -prev / (v - prev));
    prev = v;
  }
  expect(crossings.length).toBeGreaterThanOrEqual(3);
  const periods = crossings.slice(1).map((c, i) => c - crossings[i]);
  return periods.reduce((a, b) => a + b, 0) / periods.length / 60;
}

describe('pendulum', () => {
  it('period 2π√(L/g) at 10°, L = 2 m (3%)', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 100 }, { length: 2, angle0: 10, mass: 1 });
    const anchor = p.data.anchor as { x: number };
    const T = measurePeriod(lab, () => mainBody(p)!.position.x - anchor.x);
    const expected = pendulumPeriod(2, 9.81);
    expect(Math.abs(T - expected) / expected).toBeLessThan(0.03);
  });

  it('period is mass independent and readout shows the formula', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 100 }, { length: 1.5, angle0: 10, mass: 10 });
    const anchor = p.data.anchor as { x: number };
    const T = measurePeriod(lab, () => mainBody(p)!.position.x - anchor.x);
    expect(Math.abs(T - pendulumPeriod(1.5, 9.81)) / pendulumPeriod(1.5, 9.81)).toBeLessThan(0.03);
    expect(getDef('pendulum')!.readout!(p, testRc())[1]).toContain('2.46 s');
  });

  it('keeps its length (rigid)', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 100 }, { length: 3, angle0: 60 });
    const a = p.data.anchor as { x: number; y: number };
    let maxErr = 0;
    for (let i = 0; i < 300; i++) {
      lab.step();
      const b = mainBody(p)!.position;
      maxErr = Math.max(maxErr, Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 300));
    }
    expect(maxErr).toBeLessThan(3);
  });
});

describe('spring', () => {
  it('period 2π√(m/k), m = 1, k = 20 (5%)', () => {
    const lab = new Lab();
    const s = lab.add('spring', { x: 800, y: 80 }, { k: 20, mass: 1, stretch: 0.49 + 0.3 });
    const eqExt = 9.81 / 20;
    const T = measurePeriod(lab, () => -(springState(s).ext - eqExt));
    const expected = springPeriod(1, 20);
    expect(Math.abs(T - expected) / expected).toBeLessThan(0.05);
  });

  it('period depends on mass (m = 4 → 2×)', () => {
    const lab = new Lab();
    const s = lab.add('spring', { x: 800, y: 40 }, { k: 80, mass: 4, stretch: (4 * 9.81) / 80 + 0.2 });
    const eqExt = (4 * 9.81) / 80;
    const T = measurePeriod(lab, () => -(springState(s).ext - eqExt));
    expect(Math.abs(T - springPeriod(4, 80)) / springPeriod(4, 80)).toBeLessThan(0.05);
  });

  it('equilibrium stretch = mg/k (5%)', () => {
    const lab = new Lab();
    const s = lab.add('spring', { x: 800, y: 80 }, { k: 40, mass: 2, stretch: 0 });
    // Average the extension over many oscillations (no damping) to get the equilibrium.
    let sum = 0;
    const n = 1200;
    for (let i = 0; i < n; i++) {
      lab.step();
      sum += springState(s).ext;
    }
    const expected = (2 * 9.81) / 40;
    expect(Math.abs(sum / n - expected) / expected).toBeLessThan(0.05);
  });

  it('round-trips', () => {
    const lab = new Lab();
    const s = lab.add('spring', { x: 800, y: 80 });
    lab.steps(10);
    const ser = getDef('spring')!.serialize(s);
    const lab2 = new Lab();
    lab2.loadThings([ser]);
    expect(getDef('spring')!.serialize(lab2.things[0])).toEqual(ser);
  });
});
