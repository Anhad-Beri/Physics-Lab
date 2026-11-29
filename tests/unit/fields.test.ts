import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { arrowsAlong, fieldAt, fieldLines, rk4Step } from '../../src/physics/fields';
import { magnetLines, poles } from '../../src/equipment/magnet';
import { getDef } from '../../src/equipment/registry';
import { testRc } from '../fixtures/rc';

const bounds = { x0: -400, y0: -400, x1: 2000, y1: 1300 };

describe('field lines (spec 01 §5.5)', () => {
  it('dipole: every line starts at N and the lines that close end at S', () => {
    const src = [
      { p: { x: 850, y: 450 }, q: 5 },
      { p: { x: 750, y: 450 }, q: -5 },
    ];
    const lines = fieldLines(src, { perUnit: 2, r0: 8, sinkR: 9, bounds, maxSteps: 3000 });
    expect(lines.length).toBe(10);
    for (const L of lines) {
      expect(Math.hypot(L.points[0].x - 850, L.points[0].y - 450)).toBeLessThan(1e-9);
      const last = L.points[L.points.length - 1];
      // Never ends back at N.
      expect(Math.hypot(last.x - 850, last.y - 450)).toBeGreaterThan(9);
    }
    const sink = lines.filter((L) => L.end === 'sink');
    expect(sink.length).toBeGreaterThanOrEqual(8);
    for (const L of sink) {
      const last = L.points[L.points.length - 1];
      expect(Math.hypot(last.x - 750, last.y - 450)).toBeLessThan(9);
    }
  });

  it('a lone positive charge: radial lines leave the bounds', () => {
    const lines = fieldLines([{ p: { x: 0, y: 0 }, q: 2 }], {
      perUnit: 4,
      r0: 5,
      sinkR: 5,
      bounds: { x0: -100, y0: -100, x1: 100, y1: 100 },
    });
    expect(lines.length).toBe(8);
    for (const L of lines) {
      expect(L.end).toBe('out');
      const a = L.points[1];
      const z = L.points[L.points.length - 1];
      // Straight: the end is along the start direction.
      expect((a.x * z.y - a.y * z.x) / (Math.hypot(a.x, a.y) * Math.hypot(z.x, z.y))).toBeCloseTo(0, 6);
    }
  });

  it('inverse square and RK4 step length', () => {
    const s = [{ p: { x: 0, y: 0 }, q: 1 }];
    const f1 = fieldAt(s, { x: 100, y: 0 }).x;
    const f2 = fieldAt(s, { x: 200, y: 0 }).x;
    expect(f1 / f2).toBeCloseTo(4, 1); // 4 px softening
    const p = rk4Step(s, { x: 50, y: 0 }, 6);
    expect(p.x).toBeCloseTo(56, 9);
    const arr = arrowsAlong(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      40,
      20,
    );
    expect(arr.map((a) => a.p.x)).toEqual([20, 60, 100]);
  });
});

describe('bar magnet (spec 01 §5.5)', () => {
  it('poles follow the magnet; its lines leave N', () => {
    const lab = new Lab();
    const m = lab.add('magnet', { x: 800, y: 400 }, { frozen: true });
    const [N, S] = poles(m);
    expect(N.p.x).toBeGreaterThan(S.p.x);
    lab.steps(1);
    const lines = magnetLines(m);
    expect(lines.length).toBeGreaterThanOrEqual(8);
    expect(lines.filter((l) => l.end === 'sink').length).toBeGreaterThanOrEqual(lines.length * 0.75);
  });

  it('opposite poles facing attract; like poles repel (no gravity)', () => {
    const gap = (flip: boolean) => {
      const lab = new Lab({ g: 0 });
      const a = lab.add('magnet', { x: 600, y: 400 }, {});
      // a's N is on its right; b faces it with S (angle 0) or N (flipped, angle π).
      const b = lab.add('magnet', { x: 800, y: 400 }, { angle: flip ? Math.PI : 0 });
      const d0 = b.bodies[0].position.x - a.bodies[0].position.x;
      lab.steps(20);
      return b.bodies[0].position.x - a.bodies[0].position.x - d0;
    };
    expect(gap(false)).toBeLessThan(-1);
    expect(gap(true)).toBeGreaterThan(1);
  });

  it('readout labels the scaled force; serializes', () => {
    const lab = new Lab({ g: 0 });
    const a = lab.add('magnet', { x: 600, y: 400 }, {});
    lab.add('magnet', { x: 900, y: 400 }, { compass: true });
    lab.steps(1);
    const lines = getDef('magnet')!.readout!(a, testRc());
    expect(lines[1]).toMatch(/scaled for visibility/);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab({ g: 0 });
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
