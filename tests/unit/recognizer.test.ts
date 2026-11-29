import { describe, it, expect } from 'vitest';
import { recognize } from '../../src/drawing/recognizer';
import { processStroke } from '../../src/drawing/smoothing';
import type { Vec } from '../../src/core/types';

/** Deterministic PRNG (mulberry32). */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Densely sample a closed polygon outline (as a user's stroke), with noise as a fraction of size. */
function strokeAround(corners: Vec[], n: number, noise: number, size: number, r: () => number): Vec[] {
  const out: Vec[] = [];
  const per = Math.ceil(n / corners.length);
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      out.push({
        x: a.x + (b.x - a.x) * t + (r() - 0.5) * 2 * noise * size,
        y: a.y + (b.y - a.y) * t + (r() - 0.5) * 2 * noise * size,
      });
    }
  }
  out.push({ ...out[0], x: out[0].x + 4 });
  return out;
}

const rotate = (pts: Vec[], c: Vec, a: number) =>
  pts.map((p) => ({
    x: c.x + (p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a),
    y: c.y + (p.x - c.x) * Math.sin(a) + (p.y - c.y) * Math.cos(a),
  }));

function genCircle(r: () => number, noise: number): Vec[] {
  const R = 40 + r() * 120;
  const c = { x: 800, y: 450 };
  const n = 60;
  const a0 = r() * Math.PI * 2;
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (i / n) * Math.PI * 2 * 1.02;
    const rr = R * (1 + (r() - 0.5) * 2 * noise);
    return { x: c.x + rr * Math.cos(a), y: c.y + rr * Math.sin(a) };
  });
  return pts;
}

function genRect(r: () => number, noise: number): Vec[] {
  const w = 80 + r() * 200;
  const h = 60 + r() * 160;
  const c = { x: 800, y: 450 };
  const cs = [
    { x: c.x - w / 2, y: c.y - h / 2 },
    { x: c.x + w / 2, y: c.y - h / 2 },
    { x: c.x + w / 2, y: c.y + h / 2 },
    { x: c.x - w / 2, y: c.y + h / 2 },
  ];
  return strokeAround(rotate(cs, c, (r() - 0.5) * Math.PI), 60, noise, Math.min(w, h), r);
}

function genTriangle(r: () => number, noise: number): Vec[] {
  const base = 160 + r() * 200;
  const ang = (20 + r() * 40) * (Math.PI / 180);
  const x0 = 600;
  const y0 = 600;
  // Right triangle with its base level (a ramp drawing), slightly rotated within ±10°.
  const cs = [
    { x: x0, y: y0 },
    { x: x0 + base, y: y0 },
    { x: x0 + base, y: y0 - base * Math.tan(ang) },
  ];
  const c = { x: x0 + base / 2, y: y0 };
  return strokeAround(rotate(cs, c, (r() - 0.5) * (Math.PI / 9)), 60, noise, base * Math.tan(ang), r);
}

function genScribble(r: () => number): Vec[] {
  // Random walk with turns: closed-ish or open, not a primitive.
  const pts: Vec[] = [{ x: 800, y: 450 }];
  let a = r() * Math.PI * 2;
  for (let i = 0; i < 60; i++) {
    a += (r() - 0.5) * 2.4;
    const l = 10 + r() * 20;
    const p = pts[pts.length - 1];
    pts.push({ x: p.x + Math.cos(a) * l, y: p.y + Math.sin(a) * l });
  }
  return pts;
}

const N = 100;
function rate(gen: (r: () => number, noise: number) => Vec[], kind: string, seed: number): number {
  const r = rng(seed);
  let ok = 0;
  for (let i = 0; i < N; i++) {
    const noise = (i / N) * 0.06;
    const pts = processStroke(gen(r, noise), 'physical');
    if (recognize(pts).kind === kind) ok++;
  }
  return ok / N;
}

describe('shape recognizer (spec 03 §7)', () => {
  it('circles ≥ 95%', () => expect(rate(genCircle, 'circle', 1)).toBeGreaterThanOrEqual(0.95));
  it('rectangles ≥ 95%', () => expect(rate(genRect, 'rect', 2)).toBeGreaterThanOrEqual(0.95));
  it('triangles ≥ 95%', () => expect(rate(genTriangle, 'triangle', 3)).toBeGreaterThanOrEqual(0.95));

  it('scribbles are not misrecognized ≥ 90%', () => {
    const r = rng(4);
    let ok = 0;
    for (let i = 0; i < N; i++) {
      const k = recognize(processStroke(genScribble(r), 'physical')).kind;
      if (k === 'none') ok++;
    }
    expect(ok / N).toBeGreaterThanOrEqual(0.9);
  });

  it('a level-based triangle reports its base; a line and a U are recognized', () => {
    const t = recognize(
      processStroke(
        strokeAround(
          [
            { x: 600, y: 600 },
            { x: 900, y: 600 },
            { x: 900, y: 430 },
          ],
          60,
          0,
          1,
          () => 0.5,
        ),
        'physical',
      ),
    );
    expect(t.kind).toBe('triangle');
    if (t.kind === 'triangle') expect(t.base).not.toBeNull();
    const line = recognize(Array.from({ length: 20 }, (_, i) => ({ x: 300 + i * 20, y: 400 + i * 2 })));
    expect(line.kind).toBe('line');
    const u = recognize(
      Array.from({ length: 21 }, (_, i) => {
        const a = Math.PI - (i / 20) * Math.PI;
        return { x: 800 + 150 * Math.cos(a), y: 400 + 150 * Math.sin(a) };
      }),
    );
    expect(u.kind).toBe('u');
  });

  it('rect reports size and rotation', () => {
    const c = { x: 800, y: 450 };
    const cs = rotate(
      [
        { x: 700, y: 400 },
        { x: 900, y: 400 },
        { x: 900, y: 500 },
        { x: 700, y: 500 },
      ],
      c,
      0.3,
    );
    const r = recognize(
      processStroke(
        strokeAround(cs, 80, 0, 1, () => 0.5),
        'physical',
      ),
    );
    expect(r.kind).toBe('rect');
    if (r.kind === 'rect') {
      expect(Math.max(r.w, r.h)).toBeCloseTo(200, -1);
      expect(Math.min(r.w, r.h)).toBeCloseTo(100, -1);
      expect(Math.abs(r.angle)).toBeCloseTo(0.3, 1);
    }
  });
});
