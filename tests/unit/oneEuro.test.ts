import { describe, it, expect } from 'vitest';
import { OneEuro } from '../../src/input/oneEuro';

/** Deterministic jitter. */
const jitter = (i: number) => Math.sin(i * 12.9898) * 6;

describe('One-Euro filter', () => {
  it('a still, jittery hand is steadied (much less spread than the raw signal)', () => {
    const f = new OneEuro(1, 0.01);
    const out: number[] = [];
    for (let i = 0; i < 120; i++) out.push(f.filter(500 + jitter(i), i * 33));
    const tail = out.slice(60);
    const spread = Math.max(...tail) - Math.min(...tail);
    // Raw spread ≈ 12 px; One-Euro at 1 Hz / β 0.01 roughly halves this 15 Hz jitter.
    expect(spread).toBeLessThan(12 * 0.6);
  });

  it('a fast move has little lag (speed raises the cutoff)', () => {
    const adaptive = new OneEuro(1, 0.01);
    const fixed = new OneEuro(1, 0);
    let a = 0;
    let b = 0;
    for (let i = 0; i <= 15; i++) {
      const x = i * 60; // 1800 px/s
      a = adaptive.filter(x, i * 33);
      b = fixed.filter(x, i * 33);
    }
    expect(900 - a).toBeLessThan(80);
    expect(900 - b).toBeGreaterThan(900 - a);
  });
});
