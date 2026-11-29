import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { buoyancyOf, surfaceY } from '../../src/equipment/waterTank';
import { readoutFor } from '../../src/equipment/readoutFor';
import { area, floatFraction, submerged } from '../../src/physics/buoyancy';
import { testRc } from '../fixtures/rc';

/** Drop a box of a material into a tank of a fluid; return the settled submerged fraction. */
function settle(material: string, fluid = 'water') {
  const lab = new Lab();
  const tank = lab.add('waterTank', { x: 800, y: 600 }, { fluid });
  const box = lab.add('box', { x: 800, y: surfaceY(tank) - 60 }, { material });
  lab.release();
  lab.steps(60 * 12);
  return { lab, tank, box, info: buoyancyOf(box) };
}

describe('buoyancy (spec 01 §5.8)', () => {
  it('clipping: half a square below the surface is half its area', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(area(submerged(sq, -50, 500, 50, 500))).toBeCloseTo(5000, 6);
    expect(area(submerged(sq, -50, 500, 200, 500))).toBe(0);
    // A tilted square, fully under.
    expect(area(submerged(sq, -50, 500, -10, 500))).toBeCloseTo(10000, 6);
  });

  it('validation: wood (600) floats 60% submerged in water; ice ~92%', () => {
    for (const [mat, rho] of [
      ['wood', 600],
      ['ice', 917],
    ] as const) {
      const { info, box, tank } = settle(mat);
      expect(info).not.toBeNull();
      expect(info!.frac).toBeCloseTo(floatFraction(rho, 1000), 1);
      expect(Math.abs(info!.frac - rho / 1000)).toBeLessThan(0.04);
      // Floating, not resting on the bottom.
      const d = tank.data as { origin: { y: number }; h: number };
      expect(box.bodies[0].position.y).toBeLessThan(d.origin.y + d.h - 40);
      // At rest: F_b ≈ mg.
      expect(info!.Fb).toBeCloseTo(box.bodies[0].mass * 9.81, 0);
    }
  });

  it('steel sinks in water but floats in mercury (57%)', () => {
    const w = settle('steel');
    const d = w.tank.data as { origin: { y: number }; h: number };
    expect(w.box.bodies[0].position.y).toBeGreaterThan(d.origin.y + d.h - 40);
    const m = settle('steel', 'mercury');
    expect(Math.abs(m.info!.frac - 7800 / 13600)).toBeLessThan(0.04);
  });

  it('readout per object: F_b, submerged %, floats / sinks; tank round-trips', () => {
    const { lab, box } = settle('wood');
    const lines = readoutFor(box, testRc());
    expect(lines.join(' ')).toMatch(/F_b = .*% submerged/);
    expect(lines.join(' ')).toMatch(/floats/);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
    expect(getDef('waterTank')!.readout!(lab.things[0], testRc())[0]).toMatch(/1000/);
  });
});
