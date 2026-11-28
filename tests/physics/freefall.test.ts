import { describe, it, expect } from 'vitest';
import { newWorld, ball, stepUntil, touchesGround } from './helpers';
import { GROUND_Y } from '../../src/core/units';

describe('free fall', () => {
  it('1 kg and 10 kg land within 1 step of each other', () => {
    const w = newWorld();
    const a = ball(w, 400, 300, 30, 1);
    const b = ball(w, 1000, 300, 30, 10);
    let ta = -1;
    let tb = -1;
    for (let i = 1; i < 2000 && (ta < 0 || tb < 0); i++) {
      w.step();
      if (ta < 0 && touchesGround(a)) ta = i;
      if (tb < 0 && touchesGround(b)) tb = i;
    }
    expect(ta).toBeGreaterThan(0);
    expect(Math.abs(ta - tb)).toBeLessThanOrEqual(1);
  });

  it('t = sqrt(2h/g) for h = 5 m (3%)', () => {
    for (const g of [9.81, 1.62, 24.79]) {
      const w = newWorld(g);
      const r = 20;
      const h = 5;
      const b = ball(w, 800, GROUND_Y - h * 100 - r, r, 1);
      const n = stepUntil(w, () => touchesGround(b));
      const t = n / 60;
      const expected = Math.sqrt((2 * h) / g);
      expect(Math.abs(t - expected) / expected).toBeLessThan(0.03);
    }
  });

  it('bodies rest on the ground at y = 860', () => {
    const w = newWorld();
    const b = ball(w, 800, 500, 30, 2);
    stepUntil(w, () => false, 300);
    expect(b.position.y + 30).toBeCloseTo(GROUND_Y, 0);
  });

  it('physics is independent of the view (no window state involved)', () => {
    const run = () => {
      const w = newWorld();
      const b = ball(w, 800, 200);
      stepUntil(w, () => false, 50);
      return b.position.y;
    };
    expect(run()).toBe(run());
  });
});
