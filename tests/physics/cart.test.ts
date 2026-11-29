import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { measuredAccel } from '../../src/equipment/cart';
import { testRc } from '../fixtures/rc';

describe('cart + thruster (spec 01 §5.4)', () => {
  for (const [F, m] of [
    [10, 2],
    [5, 1],
    [20, 5],
  ] as const) {
    it(`F = ${F} N, m = ${m} kg: measured a within 5 % of F/m`, () => {
      const lab = new Lab();
      const t = lab.add('cart', { x: 200, y: 820 }, { F, mass: m });
      lab.steps(20); // held: nothing moves
      expect(Math.abs(t.bodies[0].velocity.x)).toBeLessThan(1e-9);
      lab.release();
      lab.steps(45);
      const a = measuredAccel(t)!;
      expect(Math.abs(a - F / m) / (F / m)).toBeLessThan(0.05);
      const lines = getDef('cart')!.readout!(t, testRc());
      expect(lines[1]).toContain('a = F/m');
      expect(lines[lines.length - 1]).toMatch(/measured a = \d/);
    });
  }

  it('small F on a heavy cart: friction shown, and the measured a matches (F − μmg)/m', () => {
    const lab = new Lab();
    const t = lab.add('cart', { x: 200, y: 820 }, { F: 2, mass: 4, frozen: false });
    lab.steps(45);
    const net = (2 - 0.01 * 4 * 9.81) / 4;
    expect(Math.abs(measuredAccel(t)! - net) / net).toBeLessThan(0.05);
    expect(getDef('cart')!.readout!(t, testRc())[2]).toMatch(/μ = 0\.01.*0\.402 m\/s²/);
  });

  it('thrust direction left; no thruster coasts; serializes', () => {
    const lab = new Lab();
    const t = lab.add('cart', { x: 1200, y: 820 }, { F: 4, mass: 1, dir: -1, frozen: false });
    lab.steps(30);
    expect(t.bodies[0].velocity.x).toBeLessThan(-0.5);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
    const c = lab.add('cart', { x: 400, y: 820 }, { F: 0, frozen: false });
    lab.steps(30);
    expect(Math.abs(c.bodies[0].velocity.x)).toBeLessThan(0.01);
  });
});
