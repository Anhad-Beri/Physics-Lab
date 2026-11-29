import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { atwood } from '../../src/equipment/pulley';
import { testRc } from '../fixtures/rc';

const G = 9.81;
const vy = (lab: Lab, i: number) => (lab.things[0].bodies[i].velocity.y * 60) / 100;

function run(m1: number, m2: number) {
  const lab = new Lab();
  // The lighter block starts low so it has room to rise.
  const lens = m1 >= m2 ? { l1: 150, l2: 450 } : { l1: 450, l2: 150 };
  const t = lab.add('pulley', { x: 800, y: 120 }, { m1, m2, ...lens });
  lab.steps(10);
  // Held until released.
  expect(t.bodies[0].position.y).toBeCloseTo(120 + lens.l1, 0);
  lab.release();
  lab.steps(10);
  const v1 = vy(lab, 0);
  lab.steps(30);
  const a1 = (vy(lab, 0) - v1) / 0.5;
  const a2 = (vy(lab, 1) - 0) / 0.5;
  return { lab, t, a1, v2: vy(lab, 1), a2 };
}

describe('pulley / Atwood machine (spec 01 §5.4, §9)', () => {
  it('validation: a = (m1−m2)g/(m1+m2), m1 = 3, m2 = 1 (5 %)', () => {
    const { a1, lab, t } = run(3, 1);
    const exp = atwood(3, 1, G).a;
    expect(exp).toBeCloseTo(4.905, 3);
    expect(Math.abs(a1 - exp) / exp).toBeLessThan(0.05);
    // The other block rises at the same speed (inextensible rope).
    expect(vy(lab, 1)).toBeCloseTo(-vy(lab, 0), 1);
    // Measured tension ≈ 2m1m2g/(m1+m2).
    const T = atwood(3, 1, G).T;
    expect(Math.abs((t.data.tension as number) - T) / T).toBeLessThan(0.05);
  });

  it('equal masses stay put; reversed masses accelerate the other way', () => {
    expect(Math.abs(run(2, 2).a1)).toBeLessThan(0.05);
    const r = run(1, 3);
    expect(r.a1).toBeLessThan(-4.5);
  });

  it('the wheel turns with the rope; the rising block stops at the wheel', () => {
    const lab = new Lab();
    const t = lab.add('pulley', { x: 800, y: 120 }, { m1: 3, m2: 1, frozen: false });
    lab.steps(30);
    expect(Math.abs(t.data.phi as number)).toBeGreaterThan(0.5);
    lab.steps(400);
    const b2 = t.bodies[1];
    expect(b2.position.y).toBeGreaterThan(120);
    expect(Math.abs(b2.velocity.y)).toBeLessThan(0.5);
  });

  it('readout shows the predictions; serializes', () => {
    const lab = new Lab();
    const t = lab.add('pulley', { x: 800, y: 120 }, { m1: 3, m2: 1 });
    const lines = getDef('pulley')!.readout!(t, testRc());
    expect(lines[1]).toMatch(/4\.9\d? m\/s²/);
    expect(lines[2]).toMatch(/14\.7 N/);
    const s = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(s);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(s);
    expect(lab2.things[0].frozen).toBe(true);
  });
});
