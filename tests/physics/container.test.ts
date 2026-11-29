import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { mainBody } from '../../src/equipment/base';
import { getDef } from '../../src/equipment/registry';
import { FILL_MAX, FILL_MIN, fillSpots } from '../../src/equipment/container';
import { trackPoints } from '../../src/equipment/track';

const cup = (c: { x: number; y: number }, R: number) =>
  Array.from({ length: 25 }, (_, i) => {
    const a = Math.PI - (i / 24) * Math.PI;
    return { x: c.x + R * Math.cos(a), y: c.y + R * Math.sin(a) };
  });

describe('container (spec 03 §8)', () => {
  it('fill spots sit inside the cup without overlapping', () => {
    const pts = cup({ x: 800, y: 300 }, 250);
    const spots = fillSpots(pts, 10, 15);
    expect(spots.length).toBe(FILL_MAX);
    for (const s of spots) expect(Math.hypot(s.x - 800, s.y - 300)).toBeLessThan(250 - 15);
    for (let i = 0; i < spots.length; i++)
      for (let j = i + 1; j < spots.length; j++)
        expect(Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y)).toBeGreaterThanOrEqual(30);
  });

  it('"Fill with balls" spawns 10–30 balls that stay inside', () => {
    const lab = new Lab();
    const t = lab.add('container', { x: 0, y: 0 }, { points: cup({ x: 800, y: 300 }, 250) });
    expect(mainBody(t)!.isStatic).toBe(true);
    getDef('container')!.setProp!(t, 'fillBalls', true, lab);
    const balls = lab.things.filter((x) => x.type === 'ball');
    expect(balls.length).toBeGreaterThanOrEqual(FILL_MIN);
    expect(balls.length).toBeLessThanOrEqual(FILL_MAX);
    lab.steps(60 * 4);
    const pts = trackPoints(t);
    const rim = Math.max(pts[0].y, pts.at(-1)!.y);
    for (const b of balls) {
      const p = mainBody(b)!.position;
      expect(Math.hypot(p.x - 800, p.y - 300)).toBeLessThan(250);
      expect(p.y).toBeGreaterThan(rim - 10);
    }
  });

  it('a small cup still gets what fits; round-trips like a track', () => {
    const lab = new Lab();
    const t = lab.add('container', { x: 0, y: 0 }, { points: cup({ x: 600, y: 400 }, 90) });
    expect(fillSpots(trackPoints(t), 10, 15).length).toBeGreaterThan(3);
    const s = getDef('container')!.serialize(t);
    const lab2 = new Lab();
    lab2.loadThings([JSON.parse(JSON.stringify(s))]);
    expect(getDef('container')!.serialize(lab2.things[0])).toEqual(s);
  });
});

describe('water particles (spec 01 §5.8)', () => {
  it('"Fill with water" pours ≤ 200 drops (r 6) that stay in the cup', () => {
    const lab = new Lab();
    const t = lab.add('container', { x: 0, y: 0 }, { points: cup({ x: 800, y: 300 }, 250) });
    getDef('container')!.setProp!(t, 'fillWater', true, lab);
    const w = lab.things.find((x) => x.type === 'water')!;
    expect(w.bodies.length).toBeGreaterThan(50);
    expect(w.bodies.length).toBeLessThanOrEqual(200);
    expect(w.bodies[0].restitution).toBe(0);
    lab.steps(60 * 3);
    const inside = w.bodies.filter((b) => Math.hypot(b.position.x - 800, b.position.y - 300) < 250).length;
    expect(inside / w.bodies.length).toBeGreaterThan(0.97);
  });

  it('a pour from the menu makes a block of drops; saves where they are', () => {
    const lab = new Lab();
    const w = lab.add('water', { x: 600, y: 400 }, { count: 80 });
    expect(w.bodies.length).toBe(80);
    lab.steps(30);
    const s = getDef('water')!.serialize(w);
    const lab2 = new Lab();
    lab2.loadThings([JSON.parse(JSON.stringify(s))]);
    expect(lab2.things[0].bodies.length).toBe(80);
  });
});
