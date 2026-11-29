import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { balanceAt, HINT_MASS } from '../../src/equipment/seesaw';
import { testRc } from '../fixtures/rc';

const G = 9.81;

/** Seesaw (5 m plank, centred fulcrum) held level, with boxes placed at arms (m) and masses (kg). */
function setup(items: [number, number][]) {
  const lab = new Lab();
  const s = lab.add('seesaw', { x: 800, y: 0 }, { length: 5, frozen: true });
  const pivot = s.data.pivot as { x: number; y: number };
  for (const [arm, m] of items) {
    lab.add('box', { x: pivot.x + arm * 100, y: pivot.y - 7 - 14 - 32 - 1 }, { mass: m, size: 0.6 });
  }
  lab.steps(30); // settle on the held plank
  return { lab, s };
}

const omega = (lab: Lab) => lab.things[0].bodies[0].angularVelocity * 60; // rad/s

describe('seesaw / lever (spec 01 §5.4, §9)', () => {
  it('validation: 2 kg at 1 m vs 1 kg at 2 m balances, |α| < 0.05 rad/s²', () => {
    const { lab, s } = setup([
      [-1, 2],
      [2, 1],
    ]);
    const def = getDef('seesaw')!;
    def.setProp(s, 'frozen', false, lab);
    lab.steps(1);
    const w0 = omega(lab);
    lab.steps(30);
    const alpha = (omega(lab) - w0) / 0.5;
    expect(Math.abs(alpha)).toBeLessThan(0.05);
    const lines = def.readout!(s, testRc());
    expect(lines[0]).toMatch(/balanced/);
    expect(lines.length).toBe(3);
  });

  it('unbalanced: the heavier side goes down; readout sign and value', () => {
    const { lab, s } = setup([
      [-1, 2],
      [1, 1],
    ]);
    const def = getDef('seesaw')!;
    lab.steps(1);
    const lines = def.readout!(s, testRc());
    // Στ = 1·g·1 − 2·g·1 = −9.81 N·m (anticlockwise: left side down).
    expect(lines[0]).toMatch(/−9\.81 N·m ↺|-9\.81 N·m ↺/);
    def.setProp(s, 'frozen', false, lab);
    lab.steps(20);
    expect(s.bodies[0].angle).toBeLessThan(-0.02);
  });

  it('balance hint: where 1 kg balances the rows', () => {
    const rows = [{ id: 'a', name: 'A', m: 2, d: -1, tau: -2 * G }];
    expect(balanceAt(rows, HINT_MASS, G, 2.5)).toBeCloseTo(2);
    expect(balanceAt(rows, HINT_MASS, G, 1.5)).toBeNull();
    expect(balanceAt([], 1, G, 2)).toBeNull();
  });

  it('fulcrum offset: the plank weight counts; serializes', () => {
    const lab = new Lab();
    const s = lab.add('seesaw', { x: 800, y: 0 }, { length: 4, fulcrum: 1, mass: 2, frozen: true });
    lab.steps(1);
    const lines = getDef('seesaw')!.readout!(s, testRc());
    // Plank centre 1 m left of the pivot: τ = −2·g·1.
    expect(lines.some((l) => l.startsWith('Plank'))).toBe(true);
    expect(lines[0]).toMatch(/19\.6 N·m/);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
