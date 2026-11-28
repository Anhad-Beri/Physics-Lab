import { describe, it, expect } from 'vitest';
import { View } from '../../src/render/view';

const pts = [
  { x: 0, y: 0 },
  { x: 1600, y: 900 },
  { x: 123.4, y: 567.8 },
  { x: 800, y: 860 },
];

describe('View', () => {
  it('letterboxes a tall window', () => {
    const v = View.fit(1600, 1200);
    expect(v.scale).toBe(1);
    expect(v.offsetX).toBe(0);
    expect(v.offsetY).toBe(150);
  });
  it('pillarboxes a wide window', () => {
    const v = View.fit(2000, 900);
    expect(v.scale).toBe(1);
    expect(v.offsetX).toBe(200);
  });
  it('round-trips stage <-> window <-> video at several sizes', () => {
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [1080, 1920],
      [733, 911],
    ]) {
      const v = View.fit(w, h);
      for (const p of pts) {
        const back = v.toStage(v.toTarget(p));
        expect(back.x).toBeCloseTo(p.x, 6);
        expect(back.y).toBeCloseTo(p.y, 6);
      }
      // window -> stage -> video mapping keeps relative position
      const out = View.fit(1920, 1080);
      const stage = v.toStage(v.toTarget({ x: 400, y: 300 }));
      const vid = out.toTarget(stage);
      expect(vid.x).toBeCloseTo(480);
      expect(vid.y).toBeCloseTo(360);
    }
  });
  it('round-trips with zoom', () => {
    const v = View.fit(1280, 720);
    v.setZoom(2.5, { x: 400, y: 600 });
    for (const p of pts) {
      const back = v.toStage(v.toTarget(p));
      expect(back.x).toBeCloseTo(p.x, 6);
      expect(back.y).toBeCloseTo(p.y, 6);
    }
    // focus point stays fixed under zoom
    const f = v.toTarget({ x: 400, y: 600 });
    const unz = View.fit(1280, 720).toTarget({ x: 400, y: 600 });
    expect(f.x).toBeCloseTo(unz.x);
    expect(f.y).toBeCloseTo(unz.y);
    // matrix agrees with toTarget
    const m = v.matrix();
    const p = { x: 1000, y: 200 };
    const t = v.toTarget(p);
    expect(p.x * m.s + m.tx).toBeCloseTo(t.x);
    expect(p.y * m.s + m.ty).toBeCloseTo(t.y);
  });
  it('zoom is clamped 1..3', () => {
    const v = new View();
    v.setZoom(10);
    expect(v.zoom).toBe(3);
    v.setZoom(0.2);
    expect(v.zoom).toBe(1);
  });
  it('resize changes only the view, never stage coordinates', () => {
    const v = View.fit(1600, 900);
    const stagePt = { x: 300, y: 700 };
    v.resize(800, 450);
    const t = v.toTarget(stagePt);
    expect(t).toEqual({ x: 150, y: 350 });
    expect(v.toStage(t)).toEqual(stagePt);
  });
  it('maps a region (vertical crop)', () => {
    const v = new View();
    v.mapRegion({ x: 400, y: 200, w: 600, h: 600 }, { x: 0, y: 768, w: 1080, h: 1152 }, 'cover');
    const c = v.toTarget({ x: 700, y: 500 });
    expect(c.x).toBeCloseTo(540);
    expect(c.y).toBeCloseTo(768 + 576);
  });
});
