import { describe, it, expect } from 'vitest';
import { LaserTrail, LASER_TRAIL_MS } from '../../src/drawing/laser';

describe('laser trail buffer (spec 03 §4)', () => {
  it('keeps the last 0.8 s per hand with fading opacity, then expires', () => {
    const t = new LaserTrail();
    for (let i = 0; i <= 10; i++) t.push('m', { x: i * 10, y: 0 }, i * 100);
    const tr = t.trailsAt(1000);
    expect(tr).toHaveLength(1);
    // Samples at 200…1000 ms survive (age ≤ 800 ms).
    expect(tr[0].points.map((p) => p.x)).toEqual([20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(tr[0].points.at(-1)!.a).toBe(1);
    expect(tr[0].points[0].a).toBeCloseTo(0);
    expect(t.trailsAt(1000 + LASER_TRAIL_MS + 1)).toEqual([]);
    expect(t.empty).toBe(true);
  });

  it('a still cursor refreshes its last sample instead of piling up', () => {
    const t = new LaserTrail();
    for (let i = 0; i < 50; i++) t.push('m', { x: 5, y: 5 }, i * 16);
    expect(t.trailsAt(800)[0].points).toHaveLength(1);
  });

  it('hands are independent; clear empties', () => {
    const t = new LaserTrail();
    t.push('a', { x: 0, y: 0 }, 0);
    t.push('b', { x: 1, y: 1 }, 500);
    expect(t.trailsAt(900).map((x) => x.hand)).toEqual(['b']);
    t.clear();
    expect(t.empty).toBe(true);
  });
});
