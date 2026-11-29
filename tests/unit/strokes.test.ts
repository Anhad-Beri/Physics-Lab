import { describe, it, expect } from 'vitest';
import { chaikin, pathLength, processStroke, rdp } from '../../src/drawing/smoothing';
import { StrokeCapture } from '../../src/drawing/strokes';

const line = (n: number, f: (i: number) => { x: number; y: number }) =>
  Array.from({ length: n }, (_, i) => f(i));

describe('smoothing (spec 03 §1)', () => {
  it('chaikin keeps endpoints and doubles segments per iteration', () => {
    const p = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    const c1 = chaikin(p, 1);
    expect(c1[0]).toEqual({ x: 0, y: 0 });
    expect(c1.at(-1)).toEqual({ x: 100, y: 100 });
    expect(c1.length).toBe(6);
    expect(chaikin(p, 2).length).toBe(12);
    expect(chaikin(p, 2).some((q) => q.x === 100 && q.y === 0)).toBe(false);
  });

  it('chaikin closed polyline wraps around', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(chaikin(sq, 1, true).length).toBe(8);
  });

  it('rdp removes noise within ε and keeps real corners', () => {
    const noisy = line(50, (i) => ({ x: i * 4, y: (i % 2 ? 1 : -1) * 1.5 }));
    expect(rdp(noisy, 4).length).toBe(2);
    const corner = [
      ...line(20, (i) => ({ x: i * 5, y: 0 })),
      ...line(20, (i) => ({ x: 100, y: (i + 1) * 5 })),
    ];
    const r = rdp(corner, 4);
    expect(r).toEqual([
      { x: 0, y: 0 },
      { x: 95, y: 0 },
      { x: 100, y: 5 },
      { x: 100, y: 100 },
    ]);
  });

  it('rdp handles 10k points', () => {
    const big = line(10000, (i) => ({ x: i, y: Math.sin(i / 50) * 40 }));
    expect(rdp(big, 1.5).length).toBeGreaterThan(20);
  });

  it('chalk keeps more detail than physical tools; a circle stays round', () => {
    const circle = line(60, (i) => ({
      x: 400 + 100 * Math.cos((i / 59) * Math.PI * 2),
      y: 300 + 100 * Math.sin((i / 59) * Math.PI * 2),
    }));
    const phys = processStroke(circle, 'physical');
    const chalk = processStroke(circle, 'chalk');
    expect(chalk.length).toBeGreaterThan(phys.length);
    for (const q of phys) expect(Math.hypot(q.x - 400, q.y - 300)).toBeGreaterThan(90);
    expect(pathLength(phys)).toBeGreaterThan(560);
  });
});

describe('stroke capture', () => {
  it('appends only points > 3 px apart; processes on release', () => {
    const s = new StrokeCapture('physical');
    s.begin('m', { x: 0, y: 0 }, 0);
    expect(s.add('m', { x: 2, y: 0 })).toBe(false);
    expect(s.add('m', { x: 4, y: 0 })).toBe(true);
    for (let i = 2; i <= 30; i++) s.add('m', { x: i * 4, y: 0 });
    expect(s.previews()[0].points.length).toBeGreaterThan(2);
    const e = s.end('m', { x: 120, y: 0 }, 500)!;
    expect(e.kind).toBe('stroke');
    if (e.kind === 'stroke') {
      expect(e.points).toEqual([
        { x: 0, y: 0 },
        { x: 120, y: 0 },
      ]);
      expect(e.length).toBeCloseTo(120);
      expect(e.endedAt - e.startedAt).toBe(500);
    }
    expect(s.active).toBe(false);
  });

  it('strokes under 12 px are taps', () => {
    const s = new StrokeCapture();
    s.begin('m', { x: 50, y: 50 });
    s.add('m', { x: 55, y: 52 });
    expect(s.end('m', { x: 58, y: 53 })).toEqual({ kind: 'tap', at: { x: 50, y: 50 }, hand: 'm' });
  });

  it('two hands draw independently; cancel drops a stroke', () => {
    const s = new StrokeCapture();
    s.begin('a', { x: 0, y: 0 });
    s.begin('b', { x: 500, y: 0 });
    for (let i = 1; i < 10; i++) {
      s.add('a', { x: i * 10, y: 0 });
      s.add('b', { x: 500, y: i * 10 });
    }
    s.cancel('b');
    expect(s.previews().map((p) => p.hand)).toEqual(['a']);
    expect(s.end('b')).toBeNull();
  });
});
