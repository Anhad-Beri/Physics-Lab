import { describe, it, expect } from 'vitest';
import { centroid, checkPolygon, closeStroke, polygonArea, selfIntersects } from '../../src/drawing/polygon';

const sq = (x: number, y: number, s: number) => [
  { x, y },
  { x: x + s, y },
  { x: x + s, y: y + s },
  { x, y: y + s },
];

describe('closed shapes (spec 03 §6)', () => {
  it('area and centroid', () => {
    expect(polygonArea(sq(0, 0, 100))).toBe(10000);
    expect(centroid(sq(100, 200, 100))).toEqual({ x: 150, y: 250 });
  });

  it('a stroke ending within 30 px of its start closes', () => {
    const s = [...sq(0, 0, 200), { x: 10, y: 15 }];
    expect(closeStroke(s)).toHaveLength(5);
    expect(
      closeStroke([
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 200 },
        { x: 100, y: 260 },
      ]),
    ).toBeNull();
  });

  it('a path that crosses itself self-closes, trimming the tails', () => {
    // Starts at left, loops round, and crosses the first segment.
    const s = [
      { x: -50, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 200 },
      { x: 0, y: 200 },
      { x: 0, y: -60 },
    ];
    const loop = closeStroke(s)!;
    expect(loop[0].x).toBeCloseTo(0);
    expect(loop[0].y).toBeCloseTo(0);
    expect(polygonArea(loop)).toBeCloseTo(40000);
  });

  it('self-intersecting polygons are refused', () => {
    const bowtie = [
      { x: 0, y: 0 },
      { x: 200, y: 200 },
      { x: 200, y: 0 },
      { x: 0, y: 200 },
    ];
    expect(selfIntersects(bowtie)).toBe(true);
    expect(selfIntersects(sq(0, 0, 100))).toBe(false);
    const c = checkPolygon(bowtie);
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.reason).toMatch(/simpler shape/);
  });

  it('too big, too small and slivers are refused', () => {
    expect(checkPolygon(sq(0, 0, 100)).ok).toBe(true); // 1 m²
    expect(checkPolygon(sq(0, 0, 200)).ok).toBe(false); // 2 m × 2 m = 4 m² > 3
    expect(checkPolygon(sq(0, 0, 5)).ok).toBe(false); // 25 cm²
    const sliver = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 8 },
      { x: 0, y: 8 },
    ];
    const r = checkPolygon(sliver);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/thin/);
  });
});
