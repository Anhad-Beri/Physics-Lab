import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { fire, muzzle, projectile, trajectory } from '../../src/equipment/launcher';
import { testRc } from '../fixtures/rc';

const G = 9.81;

describe('projectile launcher (spec 01 §5.4, §9)', () => {
  it('validation: v0 = 8 m/s at 45°, no air: range back at launch height within 3 %', () => {
    const lab = new Lab();
    const l = lab.add('launcher', { x: 200, y: 860 }, { v0: 8, angle: 45 });
    const m0 = muzzle(l);
    const ball = fire(l, lab)!;
    const b = ball.bodies[0];
    let prev = { ...b.position };
    let range = NaN;
    let flight = NaN;
    for (let i = 1; i < 300; i++) {
      lab.steps(1);
      const p = b.position;
      if (i > 5 && prev.y <= m0.y && p.y > m0.y) {
        // Interpolate the crossing of the launch height.
        const f = (m0.y - prev.y) / (p.y - prev.y);
        range = (prev.x + f * (p.x - prev.x) - m0.x) / 100;
        flight = (i - 1 + f) / 60;
        break;
      }
      prev = { ...p };
    }
    const exp = projectile(8, 45, G);
    expect(exp.R).toBeCloseTo(6.524, 2);
    expect(Math.abs(range - exp.R) / exp.R).toBeLessThan(0.03);
    expect(Math.abs(flight - exp.t) / exp.t).toBeLessThan(0.03);
  });

  it('readout and trajectory preview agree with the formulas', () => {
    const lab = new Lab();
    const l = lab.add('launcher', { x: 200, y: 860 }, { v0: 8, angle: 45 });
    const lines = getDef('launcher')!.readout!(l, testRc());
    expect(lines[1]).toMatch(/6\.52 m/);
    expect(lines[2]).toMatch(/1\.63 m/);
    expect(lines[3]).toMatch(/1\.15 s/);
    const path = trajectory(l, G);
    const m = muzzle(l);
    // The highest point of the preview is H above the muzzle.
    const top = Math.min(...path.map((p) => p.y));
    expect((m.y - top) / 100).toBeCloseTo(1.63, 1);
  });

  it('keeps the last 3 shots; aim by dragging the barrel; serializes', () => {
    const lab = new Lab();
    const l = lab.add('launcher', { x: 200, y: 860 }, {});
    for (let i = 0; i < 5; i++) fire(l, lab);
    expect(lab.things.filter((t) => t.type === 'ball').length).toBe(3);
    const def = getDef('launcher')!;
    const piv = { x: 200, y: 860 - 34 };
    def.moveTo!(l, { x: piv.x + 50, y: piv.y - 50 * Math.tan((30 * Math.PI) / 180) }, 'barrel');
    expect(def.getProp(l, 'angle')).toBe(30);
    def.setProp(l, 'fire', true, lab);
    expect(lab.things.filter((t) => t.type === 'ball').length).toBe(3);
    const json = JSON.parse(JSON.stringify([def.serialize(l)]));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify([def.serialize(lab2.things[0])]))).toEqual(json);
  });
});
