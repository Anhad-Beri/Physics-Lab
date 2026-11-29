import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { CHARGE_FORCE_SCALE, coulombVec } from '../../src/equipment/charge';
import { contourSegments, coulomb, potentialAt } from '../../src/physics/fields';
import { testRc } from '../fixtures/rc';

describe('charges: Coulomb force (spec 01 §5.5)', () => {
  it('F = kq₁q₂/r²: 5 μC and 5 μC at 1 m ≈ 0.225 N; doubling r quarters F', () => {
    expect(coulomb(5, 5, 1)).toBeCloseTo(0.2247, 4);
    expect(coulomb(5, 5, 1) / coulomb(5, 5, 2)).toBeCloseTo(4, 10);
    expect(coulomb(5, -5, 1)).toBeLessThan(0);
  });

  it('measured acceleration in the sim follows 1/r² (scaled), and like charges repel', () => {
    const accel = (r: number, q2: number) => {
      const lab = new Lab({ g: 0 });
      lab.add('charge', { x: 400, y: 400 }, { q: 5, frozen: true });
      const b = lab.add('charge', { x: 400 + r * 100, y: 400 }, { q: q2, mass: 0.1 });
      lab.steps(1);
      const vx = (b.bodies[0].velocity.x * 60) / 100; // m/s after one 1/60 s step
      return vx * 60;
    };
    const a1 = accel(1, 5);
    const a2 = accel(2, 5);
    expect(a1).toBeGreaterThan(0); // pushed away (+x)
    expect(a1 / a2).toBeCloseTo(4, 1);
    // a = scale × F / m
    expect(a1).toBeCloseTo((CHARGE_FORCE_SCALE * coulomb(5, 5, 1)) / 0.1, 0);
    expect(accel(1, -5)).toBeLessThan(0); // attracted
  });

  it('readout shows the physical force for the shown separation', () => {
    const lab = new Lab({ g: 0 });
    const a = lab.add('charge', { x: 400, y: 400 }, { q: 5, frozen: true });
    const b = lab.add('charge', { x: 600, y: 400 }, { q: -5, frozen: true });
    lab.steps(1);
    expect(Math.hypot(coulombVec(a, b).x, coulombVec(a, b).y)).toBeCloseTo(coulomb(5, 5, 2), 8);
    const lines = getDef('charge')!.readout!(a, testRc());
    expect(lines.join(' ')).toMatch(/0\.056/);
    expect(lines.join(' ')).toMatch(/r = 2/);
  });

  it('equipotentials: potential is kq/r; a lone charge gives circular contours', () => {
    const src = [{ p: { x: 500, y: 500 }, q: 5 }];
    expect(potentialAt(src, { x: 600, y: 500 })).toBeCloseTo(8.9875e9 * 5e-6, 0);
    const nx = 51;
    const grid = new Float64Array(nx * nx);
    for (let j = 0; j < nx; j++)
      for (let i = 0; i < nx; i++) grid[j * nx + i] = potentialAt(src, { x: 250 + i * 10, y: 250 + j * 10 });
    const level = 8.9875e9 * 5e-6; // r = 1 m
    const seg = contourSegments(grid, nx, nx, 250, 250, 10, level);
    expect(seg.length).toBeGreaterThan(20);
    for (const [a] of seg) expect(Math.hypot(a.x - 500, a.y - 500)).toBeCloseTo(100, -0.5);
  });

  it('serializes and toggles', () => {
    const lab = new Lab({ g: 0 });
    const a = lab.add('charge', { x: 400, y: 400 }, { q: -3, equipotentials: true });
    const def = getDef('charge')!;
    def.setProp(a, 'q', 7, lab);
    expect(a.name).toBe('Positive charge');
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab({ g: 0 });
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
