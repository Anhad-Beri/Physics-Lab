import { describe, it, expect } from 'vitest';
import { arrowFromStroke, arrowHead, straightness } from '../../src/drawing/arrow';
import { processStroke } from '../../src/drawing/smoothing';

const wobblyLine = Array.from({ length: 40 }, (_, i) => ({ x: 100 + i * 10, y: 300 + Math.sin(i) * 4 }));
const arc = Array.from({ length: 40 }, (_, i) => {
  const a = Math.PI + (i / 39) * Math.PI;
  return { x: 500 + 200 * Math.cos(a), y: 400 + 200 * Math.sin(a) };
});

describe('arrow tool (spec 03 §3)', () => {
  it('straightness: a line ≈ 1, a half circle ≈ 2/π', () => {
    expect(straightness(wobblyLine)).toBeGreaterThan(0.95);
    expect(straightness(arc)).toBeCloseTo(2 / Math.PI, 2);
  });

  it('a nearly straight stroke snaps to a 2-point arrow', () => {
    const a = arrowFromStroke(processStroke(wobblyLine, 'chalk'));
    expect(a.straight).toBe(true);
    expect(a.points).toHaveLength(2);
    expect(a.points[0]).toEqual(wobblyLine[0]);
    expect(a.points[1]).toEqual(wobblyLine.at(-1));
  });

  it('a curved stroke keeps its path', () => {
    const a = arrowFromStroke(processStroke(arc, 'chalk'));
    expect(a.straight).toBe(false);
    expect(a.points.length).toBeGreaterThan(5);
  });

  it('threshold is 0.9', () => {
    // An L-ish stroke: legs 100 and 45 → straightness = hypot(100,45)/145 ≈ 0.756 (curved)
    expect(
      arrowFromStroke([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 45 },
      ]).straight,
    ).toBe(false);
    // Shallow bend: legs 100 and 100 at 160° → ≈ 0.985 (straight)
    const b = { x: 100 + 100 * Math.cos(Math.PI / 9), y: 100 * Math.sin(Math.PI / 9) };
    expect(arrowFromStroke([{ x: 0, y: 0 }, { x: 100, y: 0 }, b]).straight).toBe(true);
  });

  it('head points along the end direction', () => {
    const h = arrowHead(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      6,
    )!;
    expect(h[1]).toEqual({ x: 100, y: 0 });
    expect(h[0].x).toBeLessThan(100);
    expect(h[2].x).toBeLessThan(100);
    expect(Math.sign(h[0].y)).toBe(-Math.sign(h[2].y));
  });
});
