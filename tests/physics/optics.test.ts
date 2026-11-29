import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import {
  cauchyN,
  refract,
  traceRay,
  WHITE,
  type OpticalElement,
  type RaySegment,
} from '../../src/optics/trace';
import { opticalElements } from '../../src/equipment/opticsParts';
import { imageOf, opticFor, traceSource } from '../../src/equipment/opticsSources';
import { testRc } from '../fixtures/rc';

const last = (s: RaySegment[]) => s[s.length - 1];
const dirOf = (s: RaySegment) => {
  const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  return { x: (s.b.x - s.a.x) / L, y: (s.b.y - s.a.y) / L };
};
/** Where the final segment crosses the horizontal line y = y0 (its x). */
const crossX = (s: RaySegment, y0: number) => {
  const d = dirOf(s);
  return s.a.x + ((y0 - s.a.y) / d.y) * d.x;
};

describe('optics: thin lens (spec 01 §7)', () => {
  it('converging: parallel rays meet at F', () => {
    const lens: OpticalElement = {
      kind: 'lens',
      c: { x: 500, y: 400 },
      axis: { x: 1, y: 0 },
      half: 120,
      f: 150,
    };
    for (const h of [-90, -40, 20, 70]) {
      const s = traceRay({ o: { x: 100, y: 400 + h }, d: { x: 1, y: 0 }, nm: 600, I: 1 }, [lens]);
      expect(s.length).toBe(2);
      // Crosses the axis at x = 500 + f.
      expect(crossX(last(s), 400)).toBeCloseTo(650, 6);
    }
  });

  it('diverging: rays leave as if from the near focal point', () => {
    const lens: OpticalElement = {
      kind: 'lens',
      c: { x: 500, y: 400 },
      axis: { x: 1, y: 0 },
      half: 120,
      f: -150,
    };
    for (const h of [-60, 50]) {
      const s = traceRay({ o: { x: 100, y: 400 + h }, d: { x: 1, y: 0 }, nm: 600, I: 1 }, [lens]);
      // Extend backwards to the axis: x = 500 − 150.
      expect(crossX(last(s), 400)).toBeCloseTo(350, 6);
    }
  });

  it('a lens with its axis reversed / tilted still focuses parallel rays at F', () => {
    const a = (30 * Math.PI) / 180;
    const ax = { x: Math.cos(a), y: Math.sin(a) };
    const lens: OpticalElement = {
      kind: 'lens',
      c: { x: 0, y: 0 },
      axis: { x: -ax.x, y: -ax.y },
      half: 200,
      f: 100,
    };
    const v = { x: -ax.y, y: ax.x };
    const s = traceRay(
      { o: { x: -300 * ax.x + 40 * v.x, y: -300 * ax.y + 40 * v.y }, d: ax, nm: 600, I: 1 },
      [lens],
    );
    const seg = last(s);
    const d = dirOf(seg);
    // Distance from F = (100·ax) to the outgoing line is ~0.
    const F = { x: 100 * ax.x, y: 100 * ax.y };
    const w = { x: F.x - seg.a.x, y: F.y - seg.a.y };
    expect(Math.abs(w.x * d.y - w.y * d.x)).toBeLessThan(1e-6);
  });
});

describe('optics: mirrors', () => {
  it('flat mirror: angle of incidence = angle of reflection', () => {
    const m: OpticalElement = { kind: 'mirror', a: { x: 0, y: 0 }, b: { x: 400, y: 0 } };
    for (const deg of [10, 30, 45, 60, 80]) {
      const r = (deg * Math.PI) / 180;
      // Incoming from above-left towards (200, 0), angle measured from the normal.
      const d = { x: Math.sin(r), y: Math.cos(r) };
      const s = traceRay({ o: { x: 200 - d.x * 100, y: -d.y * 100 }, d, nm: 600, I: 1 }, [m]);
      const out = dirOf(last(s));
      expect(out.x).toBeCloseTo(Math.sin(r), 9);
      expect(out.y).toBeCloseTo(-Math.cos(r), 9);
    }
  });

  it('tilted flat mirror thing reflects by 2θ; mirror pen polylines reflect', () => {
    const lab = new Lab();
    lab.add('mirror', { x: 600, y: 400 }, { angle: Math.PI / 4 });
    const els = opticalElements(lab.things);
    const s = traceRay({ o: { x: 300, y: 400 }, d: { x: 1, y: 0 }, nm: 600, I: 1 }, els);
    const out = dirOf(last(s));
    // A 45° mirror turns a horizontal ray by 90°.
    expect(Math.abs(out.x)).toBeLessThan(1e-9);
    expect(Math.abs(out.y)).toBeCloseTo(1, 9);
    const lab2 = new Lab();
    lab2.add(
      'mirror',
      { x: 600, y: 300 },
      {
        at: { x: 600, y: 300 },
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 100 },
          { x: 0, y: 200 },
        ],
      },
    );
    const s2 = traceRay(
      { o: { x: 300, y: 450 }, d: { x: 1, y: 0 }, nm: 600, I: 1 },
      opticalElements(lab2.things),
    );
    expect(dirOf(last(s2)).x).toBeCloseTo(-1, 9);
  });

  it('concave mirror: paraxial parallel rays converge near F = R/2', () => {
    const lab = new Lab();
    // Vertex at (1000, 400), reflecting side faces left (angle π), f = 1.5 m.
    lab.add('curvedMirror', { x: 1000, y: 400 }, { angle: Math.PI, f: 1.5 });
    const els = opticalElements(lab.things);
    for (const h of [-20, 15]) {
      const s = traceRay({ o: { x: 300, y: 400 + h }, d: { x: 1, y: 0 }, nm: 600, I: 1 }, els);
      expect(crossX(last(s), 400)).toBeCloseTo(850, 0);
    }
  });
});

describe('optics: refraction', () => {
  it("Snell's law and total internal reflection", () => {
    const n = { x: 0, y: -1 };
    const t1 = (40 * Math.PI) / 180;
    const out = refract({ x: Math.sin(t1), y: Math.cos(t1) }, n, 1, 1.5)!;
    expect(Math.sin(t1)).toBeCloseTo(1.5 * Math.abs(out.x), 9);
    // Glass → air beyond the critical angle (41.8°).
    const t2 = (50 * Math.PI) / 180;
    expect(refract({ x: Math.sin(t2), y: Math.cos(t2) }, n, 1.5, 1)).toBeNull();
  });

  it('glass block: the ray leaves parallel to how it entered, shifted sideways', () => {
    const lab = new Lab();
    lab.add('glassBlock', { x: 600, y: 400 }, { n: 1.5 });
    const d0 = { x: Math.cos(0.5), y: Math.sin(0.5) };
    const s = traceRay({ o: { x: 400, y: 300 }, d: d0, nm: 600, I: 1 }, opticalElements(lab.things));
    expect(s.length).toBe(3);
    const out = dirOf(last(s));
    expect(out.x).toBeCloseTo(d0.x, 6);
    expect(out.y).toBeCloseTo(d0.y, 6);
  });

  it('prism disperses white light: violet bends more than red', () => {
    expect(cauchyN(410)).toBeGreaterThan(cauchyN(650));
    const lab = new Lab();
    const src = lab.add('rayBox', { x: 300, y: 430 }, { count: 1, colour: 'white', angle: -0.15 });
    lab.add('prism', { x: 600, y: 400 }, {});
    const segs = traceSource(src, lab.things);
    const exits = new Map<number, RaySegment>();
    for (const s of segs) if (s.nm !== WHITE) exits.set(s.nm, s);
    expect(exits.size).toBe(7);
    const ang = (nm: number) => Math.atan2(dirOf(exits.get(nm)!).y, dirOf(exits.get(nm)!).x);
    // Both deviate downward (towards the base); violet more.
    expect(ang(410)).toBeGreaterThan(ang(650));
  });
});

describe('optics: image formation', () => {
  it('object at 3 m from a 1 m lens: d_i = 1.5 m, m = −0.5, real and inverted', () => {
    const lab = new Lab();
    const lens = lab.add('lens', { x: 800, y: 500 }, { f: 1 });
    const obj = lab.add('objectArrow', { x: 500, y: 500 }, {});
    const im = imageOf(obj, lens)!;
    expect(im.dO).toBeCloseTo(3, 9);
    expect(im.dI).toBeCloseTo(1.5, 9);
    expect(im.m).toBeCloseTo(-0.5, 9);
    expect(im.real).toBe(true);
    // Real image on the far side at x = 800 + 150, pointing down.
    expect(im.base.x).toBeCloseTo(950, 6);
    expect(im.tip.y).toBeGreaterThan(im.base.y);
    const lines = getDef('objectArrow')!.readout!(obj, testRc({ things: lab.things }));
    expect(lines.join(' ')).toMatch(/real, inverted, diminished/);
  });

  it('inside F: virtual, upright, magnified; mirror image forms on the same side', () => {
    const lab = new Lab();
    const lens = lab.add('lens', { x: 800, y: 500 }, { f: 1 });
    const obj = lab.add('objectArrow', { x: 750, y: 500 }, {});
    const im = imageOf(obj, lens)!;
    expect(im.dI).toBeCloseTo(-1, 9); // 1/1 − 1/0.5 = −1
    expect(im.m).toBeCloseTo(2, 9);
    expect(im.real).toBe(false);
    const lab2 = new Lab();
    const mir = lab2.add('curvedMirror', { x: 1000, y: 500 }, { angle: Math.PI, f: 1 });
    const o2 = lab2.add('objectArrow', { x: 700, y: 500 }, {});
    const im2 = imageOf(o2, mir)!;
    expect(im2.dI).toBeCloseTo(1.5, 9);
    expect(im2.base.x).toBeCloseTo(850, 6);
  });

  it('object arrows pair with an optic on their axis, never the back of a mirror', () => {
    const lab = new Lab();
    lab.add('curvedMirror', { x: 420, y: 600 }, { angle: Math.PI, f: 1 });
    const lens = lab.add('lens', { x: 900, y: 600 }, { f: 1 });
    lab.add('lens', { x: 650, y: 200 }, { f: 1 });
    const obj = lab.add('objectArrow', { x: 600, y: 600 }, {});
    expect(opticFor(obj, lab.things)).toBe(lens);
  });

  it('every optics item round-trips', () => {
    const lab = new Lab();
    for (const type of [
      'rayBox',
      'pointSource',
      'mirror',
      'curvedMirror',
      'lens',
      'glassBlock',
      'prism',
      'objectArrow',
    ])
      lab.add(type, { x: 400, y: 400 }, {});
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
