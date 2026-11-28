import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { EventBus } from '../../src/core/events';
import { GROUND_Y } from '../../src/core/units';
import { mainBody } from '../../src/equipment/base';

const ms = (vx: number) => (vx * 60) / 100;

function carts(bounce: number, va: number, ma = 1, mb = 3) {
  const lab = new Lab({ bus: new EventBus() });
  lab.world.g = 0;
  const common = { frozen: true, mu: 0, bounce };
  const a = lab.add('box', { x: 400, y: 600 }, { ...common, mass: ma, v: { x: va, y: 0 } });
  const b = lab.add('box', { x: 900, y: 600 }, { ...common, mass: mb, size: 1.4 });
  lab.release();
  lab.step();
  return { lab, a: mainBody(a)!, b: mainBody(b)!, ma, mb };
}

/** Run until the bodies have interacted and the impact is over (no contact for 10 steps). */
function runPast(lab: Lab, a: { velocity: { x: number } }, va0: number) {
  for (let i = 0; i < 900; i++) {
    lab.step();
    if (Math.abs(a.velocity.x * 0.6 - va0) > 0.05) break;
  }
  lab.steps(20);
}

describe('collisions (spec 01 §9)', () => {
  it('elastic: Σp conserved (3 %) and KE conserved (5 %)', () => {
    const { lab, a, b, ma, mb } = carts(1, 4);
    const p0 = ma * ms(a.velocity.x) + mb * ms(b.velocity.x);
    const ke0 = 0.5 * ma * ms(a.velocity.x) ** 2 + 0.5 * mb * ms(b.velocity.x) ** 2;
    runPast(lab, a, 4);
    const p1 = ma * ms(a.velocity.x) + mb * ms(b.velocity.x);
    const ke1 = 0.5 * ma * ms(a.velocity.x) ** 2 + 0.5 * mb * ms(b.velocity.x) ** 2;
    expect(Math.abs(p1 - p0)).toBeLessThan(0.03 * Math.abs(p0));
    expect(Math.abs(ke1 - ke0)).toBeLessThan(0.05 * ke0);
  });

  it('inelastic (e = 0): common velocity = Σp/Σm (5 %)', () => {
    const { lab, a, b, ma, mb } = carts(0, 4);
    const p0 = ma * ms(a.velocity.x) + mb * ms(b.velocity.x);
    runPast(lab, a, 4);
    const vc = p0 / (ma + mb);
    expect(Math.abs(ms(a.velocity.x) - vc)).toBeLessThan(0.05 * vc);
    expect(Math.abs(ms(b.velocity.x) - vc)).toBeLessThan(0.05 * vc);
  });

  it('equal masses, elastic: velocities swap (Newton’s cradle case)', () => {
    const { lab, a, b } = carts(1, 3, 2, 2);
    runPast(lab, a, 3);
    expect(Math.abs(ms(a.velocity.x))).toBeLessThan(0.15);
    expect(Math.abs(ms(b.velocity.x) - 3)).toBeLessThan(0.15);
  });

  it('resting stacks are not disturbed by the impact correction', () => {
    const lab = new Lab({ bus: new EventBus() });
    const bottom = lab.add('box', { x: 800, y: GROUND_Y - 32 });
    const top = lab.add('box', { x: 800, y: GROUND_Y - 97 });
    lab.steps(240);
    const tb = mainBody(top)!;
    expect(Math.abs(tb.velocity.y)).toBeLessThan(0.05);
    expect(Math.abs(tb.position.x - 800)).toBeLessThan(2);
    expect(mainBody(bottom)!.position.y).toBeGreaterThan(GROUND_Y - 40);
  });
});

describe('projectile (spec 01 §9)', () => {
  it('v0 = 8 m/s at 45°, no air: range = v²/g (3 %)', () => {
    const lab = new Lab({ bus: new EventBus() });
    const v0 = 8;
    const c = Math.SQRT1_2;
    // A small ball launched from 3 m up so it never touches the ground before returning to launch height.
    const y0 = GROUND_Y - 300;
    const ball = lab.add(
      'ball',
      { x: 200, y: y0 },
      { frozen: true, size: 0.3, v: { x: v0 * c, y: -v0 * c } },
    );
    const b = mainBody(ball)!;
    lab.release();
    let prevY = b.position.y;
    let prevX = b.position.x;
    let rangePx = -1;
    for (let i = 0; i < 600; i++) {
      lab.step();
      if (b.velocity.y > 0 && prevY < y0 && b.position.y >= y0) {
        // Interpolate the crossing of the launch height.
        const t = (y0 - prevY) / (b.position.y - prevY);
        rangePx = prevX + (b.position.x - prevX) * t - 200;
        break;
      }
      prevY = b.position.y;
      prevX = b.position.x;
    }
    const expected = (v0 * v0) / 9.81;
    expect(rangePx).toBeGreaterThan(0);
    expect(Math.abs(rangePx / 100 - expected)).toBeLessThan(0.03 * expected);
  });
});
