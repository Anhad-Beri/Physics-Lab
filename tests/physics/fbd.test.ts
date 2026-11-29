import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { mainBody } from '../../src/equipment/base';
import { surfacePoint } from '../../src/equipment/surfaces';
import { forcesOn, fbdScale, mag, type Force } from '../../src/teaching/fbd';

const get = (fs: Force[], kind: Force['kind']) => fs.filter((f) => f.kind === kind);
const rel = (a: number, b: number) => Math.abs(a - b) / b;

describe('free-body diagrams (spec 04 §5)', () => {
  it('block at rest on a 30° ramp (μ high): N ≈ mg cos30°, f ≈ mg sin30° (10%)', () => {
    const lab = new Lab();
    const r = lab.add('ramp', { x: 800, y: 450 }, { angle: 30, mu: 0.9, len: 1200 });
    const rb = mainBody(r)!;
    const box = lab.add('box', surfacePoint(r, 0.5, 20.5), {
      mass: 2,
      size: 40 / 64,
      angle: rb.angle,
      material: 'rubber',
    });
    lab.steps(120);
    const b = mainBody(box)!;
    expect(Math.hypot(b.velocity.x, b.velocity.y)).toBeLessThan(0.05);
    const fs = forcesOn(box, { world: lab.world, things: lab.things });
    const mg = 2 * 9.81;
    expect(mag(get(fs, 'gravity')[0].F)).toBeCloseTo(mg, 6);
    const N = get(fs, 'normal');
    const f = get(fs, 'friction');
    expect(N).toHaveLength(1);
    expect(f).toHaveLength(1);
    expect(rel(mag(N[0].F), mg * Math.cos(Math.PI / 6))).toBeLessThan(0.1);
    expect(rel(mag(f[0].F), mg * Math.sin(Math.PI / 6))).toBeLessThan(0.1);
    // Normal points up out of the ramp; friction points up the slope.
    expect(N[0].F.y).toBeLessThan(0);
    expect(f[0].F.y).toBeLessThan(0);
    // The forces balance (at rest): |Σ F| small compared with mg.
    const sum = fs.reduce((s, q) => ({ x: s.x + q.F.x, y: s.y + q.F.y }), { x: 0, y: 0 });
    expect(mag(sum) / mg).toBeLessThan(0.1);
  });

  it('hanging pendulum at rest: T ≈ mg (5%), pointing at the pivot', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 200 }, { angle: 0, mass: 1.5, length: 2 });
    lab.steps(60);
    const fs = forcesOn(p, { world: lab.world, things: lab.things });
    const T = get(fs, 'tension');
    expect(T).toHaveLength(1);
    expect(rel(mag(T[0].F), 1.5 * 9.81)).toBeLessThan(0.05);
    expect(T[0].F.y).toBeLessThan(0);
    expect(Math.abs(T[0].F.x)).toBeLessThan(0.05);
  });

  it('swinging pendulum at the bottom: T = mg + mv²/L (5%)', () => {
    const lab = new Lab();
    const p = lab.add('pendulum', { x: 800, y: 200 }, { angle: 40, mass: 1, length: 2 });
    // Release by stepping until the bob passes the lowest point (max speed).
    const b = mainBody(p)!;
    let best = 0;
    let T = 0;
    for (let i = 0; i < 120; i++) {
      lab.steps(1);
      const v = Math.hypot(b.velocity.x, b.velocity.y);
      if (v > best) {
        best = v;
        T = mag(
          get(forcesOn(p, { world: lab.world, things: lab.things }), 'tension')[0]?.F ?? { x: 0, y: 0 },
        );
      }
    }
    const expected = 9.81 * (3 - 2 * Math.cos((40 * Math.PI) / 180));
    expect(rel(T, expected)).toBeLessThan(0.05);
  });

  it('hanging spring at equilibrium: F_s ≈ mg up; rope link tension shows as T', () => {
    const lab = new Lab();
    const s = lab.add('spring', { x: 600, y: 100 }, { mass: 1, k: 20 });
    lab.steps(30);
    const fs = forcesOn(s, { world: lab.world, things: lab.things });
    const Fs = get(fs, 'spring')[0];
    expect(rel(mag(Fs.F), 9.81)).toBeLessThan(0.05);
    expect(Fs.F.y).toBeLessThan(0);

    const ball = lab.add('ball', { x: 1100, y: 400 }, { mass: 2 });
    lab.add(
      'rope',
      { x: 0, y: 0 },
      { a: { id: null, off: { x: 1100, y: 150 } }, b: { id: ball.id, off: { x: 0, y: 0 } } },
    );
    lab.steps(180);
    const T = get(forcesOn(ball, { world: lab.world, things: lab.things }), 'tension')[0];
    expect(rel(mag(T.F), 2 * 9.81)).toBeLessThan(0.05);
    expect(T.F.y).toBeLessThan(0);
  });

  it('arrows are 6 px/N, scaled so the longest is ≤ 200 px', () => {
    expect(fbdScale([{ kind: 'gravity', sym: 'mg', F: { x: 0, y: 10 } }])).toBe(6);
    const big = fbdScale([{ kind: 'gravity', sym: 'mg', F: { x: 0, y: 100 } }]);
    expect(100 * big).toBeCloseTo(200, 6);
  });
});
