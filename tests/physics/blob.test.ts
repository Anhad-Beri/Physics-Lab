import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { mainBody, setFrozen } from '../../src/equipment/base';
import { getDef } from '../../src/equipment/registry';
import { blobOutline, blobProblem } from '../../src/equipment/blob';
import { GROUND_Y } from '../../src/core/units';

/** A concave "L" blob, 1.2 m × 1 m. */
const L = [
  { x: 700, y: 200 },
  { x: 760, y: 200 },
  { x: 760, y: 260 },
  { x: 820, y: 260 },
  { x: 820, y: 300 },
  { x: 700, y: 300 },
];
const blobby = Array.from({ length: 30 }, (_, i) => {
  const a = (i / 30) * Math.PI * 2;
  const r = 60 + 15 * Math.sin(3 * a);
  return { x: 800 + r * Math.cos(a), y: 300 + r * Math.sin(a) };
});

describe('closed shape → object (spec 03 §6)', () => {
  it('mass = area × 5 kg/m², plastic material', () => {
    const lab = new Lab();
    const t = lab.add('blob', { x: 0, y: 0 }, { outline: L });
    // Area: 60×100 + 60×40 = 8400 px² = 0.84 m² → 4.2 kg
    expect(getDef('blob')!.getProp(t, 'mass')).toBeCloseTo(4.2, 2);
    expect(getDef('blob')!.getProp(t, 'material')).toBe('plastic');
    expect(mainBody(t)!.mass).toBeCloseTo(4.2, 2);
    // Concave → decomposed into several parts.
    expect(mainBody(t)!.parts.length).toBeGreaterThan(2);
  });

  it('the drawn outline matches the physics body', () => {
    const lab = new Lab();
    const t = lab.add('blob', { x: 0, y: 0 }, { outline: blobby });
    const b = mainBody(t)!;
    const o = blobOutline(t);
    const minX = Math.min(...o.map((p) => p.x));
    const maxY = Math.max(...o.map((p) => p.y));
    expect(minX).toBeCloseTo(b.bounds.min.x, 0);
    expect(maxY).toBeCloseTo(b.bounds.max.y, 0);
  });

  it('a drawn blob falls and lands on the ground (no tunnelling, comes to rest)', () => {
    const lab = new Lab();
    const t = lab.add('blob', { x: 0, y: 0 }, { outline: blobby });
    const b = mainBody(t)!;
    lab.steps(240);
    const o = blobOutline(t);
    const bottom = Math.max(...o.map((p) => p.y));
    expect(bottom).toBeGreaterThan(GROUND_Y - 4);
    expect(bottom).toBeLessThan(GROUND_Y + 4);
    expect(Math.hypot(b.velocity.x, b.velocity.y)).toBeLessThan(0.5);
  });

  it('lands on a platform instead of passing through it', () => {
    const lab = new Lab();
    const plat = lab.add('platform', { x: 800, y: 600 }, { len: 600 });
    const top = mainBody(plat)!.bounds.min.y;
    const t = lab.add('blob', { x: 0, y: 0 }, { outline: L });
    lab.steps(240);
    const bottom = Math.max(...blobOutline(t).map((p) => p.y));
    expect(bottom).toBeGreaterThan(top - 4);
    expect(bottom).toBeLessThan(top + 4);
  });

  it('hover spawn floats until released; round-trips', () => {
    const lab = new Lab();
    const t = lab.add('blob', { x: 0, y: 0 }, { outline: L, hover: true });
    const y0 = mainBody(t)!.position.y;
    lab.steps(60);
    expect(mainBody(t)!.position.y).toBeCloseTo(y0);
    setFrozen(t, false, lab.world);
    lab.steps(30);
    expect(mainBody(t)!.position.y).toBeGreaterThan(y0 + 5);
    const s = getDef('blob')!.serialize(t);
    const lab2 = new Lab();
    lab2.loadThings([JSON.parse(JSON.stringify(s))]);
    expect(getDef('blob')!.serialize(lab2.things[0])).toEqual(s);
  });

  it('refuses self-intersecting, huge and sliver shapes', () => {
    expect(
      blobProblem([
        { x: 0, y: 0 },
        { x: 200, y: 200 },
        { x: 200, y: 0 },
        { x: 0, y: 200 },
      ]),
    ).toMatch(/simpler/);
    expect(
      blobProblem([
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 400 },
        { x: 0, y: 400 },
      ]),
    ).toMatch(/too big/);
    expect(blobProblem(L)).toBeNull();
  });
});
