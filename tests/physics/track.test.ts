import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { mainBody } from '../../src/equipment/base';
import { getDef } from '../../src/equipment/registry';
import { trackPoints } from '../../src/equipment/track';

/** Points of a drawn U (half circle, opening up) centred at c with radius R. */
const uPoints = (c: { x: number; y: number }, R: number, n = 24) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = Math.PI - (i / n) * Math.PI; // 180° → 0°; sin ≥ 0 so it dips below c (y down)
    return { x: c.x + R * Math.cos(a), y: c.y + R * Math.sin(a) };
  });

describe('freehand solid track (spec 03 §5)', () => {
  it('builds a static compound with Matter friction 0 and its own μ', () => {
    const lab = new Lab();
    const t = lab.add('track', { x: 0, y: 0 }, { points: uPoints({ x: 800, y: 300 }, 300) });
    const b = mainBody(t)!;
    expect(b.isStatic).toBe(true);
    expect(b.parts.length).toBeGreaterThan(20);
    for (const p of b.parts) expect(p.friction).toBe(0);
    expect((b.plugin as { mu: number }).mu).toBe(0.1);
    // Relative points round-trip to the drawn polyline.
    const pts = trackPoints(t);
    expect(pts[0].x).toBeCloseTo(500, 5);
    expect(pts.at(-1)!.x).toBeCloseTo(1100, 5);
  });

  it('a ball on a drawn slope rolls down', () => {
    const lab = new Lab();
    const pts = Array.from({ length: 12 }, (_, i) => ({
      x: 300 + i * 70,
      y: 300 + i * 35 + Math.sin(i) * 2,
    }));
    lab.add('track', { x: 0, y: 0 }, { points: pts });
    const ball = lab.add('ball', { x: 380, y: 300 }, { size: 0.6 });
    const b = mainBody(ball)!;
    lab.steps(90);
    expect(b.position.x).toBeGreaterThan(450);
    expect(b.velocity.x).toBeGreaterThan(0);
    // Still on top of the track (line y at that x), not fallen through.
    const lineY = 300 + ((b.position.x - 300) / 70) * 35;
    expect(b.position.y).toBeLessThan(lineY);
  });

  it('a ball released high in a drawn U oscillates and stays inside', () => {
    const lab = new Lab();
    const c = { x: 800, y: 260 };
    const R = 300;
    lab.add('track', { x: 0, y: 0 }, { points: uPoints(c, R), mu: 0.05 });
    const ball = lab.add('ball', { x: c.x - 200, y: c.y + 150 }, { size: 0.6 });
    const b = mainBody(ball)!;
    let crossings = 0;
    let side = Math.sign(b.position.x - c.x);
    let maxR = 0;
    for (let i = 0; i < 60 * 8; i++) {
      lab.steps(1);
      const s = Math.sign(b.position.x - c.x);
      if (s && s !== side) {
        crossings++;
        side = s;
      }
      if (b.position.y > c.y) maxR = Math.max(maxR, Math.hypot(b.position.x - c.x, b.position.y - c.y));
    }
    expect(crossings).toBeGreaterThanOrEqual(4);
    expect(maxR).toBeLessThan(R);
    expect(b.position.y).toBeGreaterThan(c.y - 40);
    expect(Math.abs(b.position.x - c.x)).toBeLessThan(R);
  });

  it('serializes and restores; make dynamic gives it mass', () => {
    const lab = new Lab();
    const t = lab.add('track', { x: 0, y: 0 }, { points: uPoints({ x: 800, y: 300 }, 200), mu: 0.3 });
    const s = getDef('track')!.serialize(t);
    const lab2 = new Lab();
    lab2.loadThings([s]);
    const t2 = lab2.things[0];
    expect(trackPoints(t2)[0].x).toBeCloseTo(trackPoints(t)[0].x, 3);
    expect(getDef('track')!.getProp(t2, 'mu')).toBe(0.3);
    getDef('track')!.setProp!(t2, 'dynamic', true, lab2);
    const b = mainBody(t2)!;
    expect(b.isStatic).toBe(false);
    expect(b.mass).toBeGreaterThan(1);
    const y0 = b.position.y;
    lab2.steps(30);
    expect(mainBody(t2)!.position.y).toBeGreaterThan(y0);
  });
});
