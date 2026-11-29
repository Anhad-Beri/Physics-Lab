import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { angleDeg, arcOf, distM, fmtDist, rulerTicks, snapPoint } from '../../src/teaching/measure';
import { testRc } from '../fixtures/rc';
import { surfacePoint } from '../../src/equipment/surfaces';

describe('measurement math (spec 04 §9)', () => {
  it('distance in metres with 2 decimals; ticks every 0.1 m with 0.5 / 1 m majors', () => {
    expect(distM({ x: 0, y: 0 }, { x: 300, y: 400 })).toBe(5);
    expect(fmtDist(1.234)).toBe('1.23 m');
    const t = rulerTicks({ x: 100, y: 100 }, { x: 225, y: 100 });
    expect(t).toHaveLength(13);
    expect(t[1].p.x).toBeCloseTo(110, 9);
    expect(t.map((k) => k.major).slice(0, 11)).toEqual([2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2]);
  });

  it('angles in [0, 180] at the vertex; the arc takes the smaller side', () => {
    const v = { x: 0, y: 0 };
    expect(angleDeg(v, { x: 10, y: 0 }, { x: 0, y: -10 })).toBeCloseTo(90, 9);
    expect(angleDeg(v, { x: 10, y: 0 }, { x: -10, y: 0.0001 })).toBeCloseTo(180, 2);
    expect(angleDeg(v, { x: 10, y: 0 }, { x: 10, y: -10 })).toBeCloseTo(45, 9);
    expect(angleDeg(v, { x: -10, y: 1 }, { x: -10, y: -1 })).toBeCloseTo(11.42, 2);
    const a = arcOf(v, { x: -10, y: 1 }, { x: -10, y: -1 });
    expect(Math.abs(a.sweep)).toBeCloseTo((11.42 * Math.PI) / 180, 3);
  });

  it('snaps to centres first, then to edges, within 12 px', () => {
    const lab = new Lab();
    const box = lab.add('box', { x: 400, y: 400 }, { size: 1 });
    const c = box.bodies[0].position;
    expect(snapPoint({ x: c.x + 8, y: c.y + 5 }, lab.things)).toMatchObject({
      kind: 'centre',
      thingId: box.id,
    });
    const top = box.bodies[0].bounds.min.y;
    const e = snapPoint({ x: c.x + 20, y: top - 9 }, lab.things);
    expect(e.kind).toBe('edge');
    expect(e.p.y).toBeCloseTo(top, 0);
    expect(snapPoint({ x: c.x, y: top - 30 }, lab.things).kind).toBe('none');
  });

  it('points near a ramp snap onto its surface; the protractor then reads the ramp angle', () => {
    const lab = new Lab();
    const ramp = lab.add('ramp', { x: 800, y: 600 }, { angle: 30, mu: 0.2 });
    // 6 px above the surface at 20 % and 70 % of the way along → snapped onto it.
    const v = snapPoint(surfacePoint(ramp, 0.2, 6), lab.things);
    const q = snapPoint(surfacePoint(ramp, 0.7, 6), lab.things);
    expect(v.kind).toBe('edge');
    expect(q.kind).toBe('edge');
    const dir = Math.sign(q.p.x - v.p.x);
    const prot = lab.add('protractor', v.p, { v: v.p, p1: { x: v.p.x + dir * 200, y: v.p.y }, p2: q.p });
    const th = getDef('protractor')!.readout!(prot, testRc())[0];
    expect(Number(th.match(/([0-9.]+)°/)![1])).toBeCloseTo(30, 0);
  });

  it('ruler / protractor things: hit parts, move, serialize round-trip', () => {
    const lab = new Lab();
    const r = lab.add('ruler', { x: 0, y: 0 }, { a: { x: 100, y: 200 }, b: { x: 350, y: 200 } });
    const def = getDef('ruler')!;
    expect(def.readout!(r, testRc())).toEqual(['d = 2.50 m']);
    expect(def.hitTest!(r, { x: 103, y: 202 })?.part).toBe('a');
    expect(def.hitTest!(r, { x: 220, y: 205 })?.part).toBeUndefined();
    expect(def.hitTest!(r, { x: 220, y: 230 })).toBeNull();
    def.moveTo!(r, { x: 500, y: 300 }); // translate: midpoint → (500, 300)
    expect(r.data.a).toEqual({ x: 375, y: 300 });
    def.moveTo!(r, { x: 625, y: 400 }, 'b');
    expect(r.data.b).toEqual({ x: 625, y: 400 });
    const s = def.serialize(r);
    const lab2 = new Lab();
    lab2.loadThings([s]);
    expect(lab2.things[0].data).toEqual(r.data);
    expect(lab2.things[0].id).toBe(r.id);
  });
});
