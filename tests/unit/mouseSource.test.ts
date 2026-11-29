import { describe, it, expect } from 'vitest';
import { MouseSource } from '../../src/input/sources/MouseSource';

/** Minimal element stand-in: records listeners so the test can fire pointer events. */
function fakeEl() {
  const ls = new Map<string, (e: unknown) => void>();
  const el = {
    addEventListener: (t: string, fn: (e: unknown) => void) => ls.set(t, fn),
    removeEventListener: () => undefined,
    setPointerCapture: () => undefined,
  };
  const fire = (t: string, x: number, y: number, pointerType = 'mouse', pointerId = 1) =>
    ls.get(t)!({
      clientX: x,
      clientY: y,
      button: 0,
      pointerType,
      pointerId,
      preventDefault: () => undefined,
    });
  return { el: el as unknown as HTMLElement, fire };
}

describe('MouseSource', () => {
  it('a press reports where it went down even if the pointer moved before the next poll', () => {
    const { el, fire } = fakeEl();
    const src = new MouseSource(el, (c) => ({ ...c }));
    fire('pointermove', 100, 100);
    expect(src.poll()[0].pinchRatio).toBe(1);
    fire('pointerdown', 100, 100);
    fire('pointermove', 112, 100);
    const f = src.poll()[0];
    expect(f.pinchRatio).toBe(0);
    expect(f.cursor).toEqual({ x: 100, y: 100 });
    // The next poll follows the pointer.
    expect(src.poll()[0].cursor).toEqual({ x: 112, y: 100 });
  });

  it('two-finger touch: the second finger is a second pinching "hand" until it lifts', () => {
    const { el, fire } = fakeEl();
    const src = new MouseSource(el, (c) => ({ ...c }));
    fire('pointerdown', 100, 100, 'touch', 7);
    fire('pointerdown', 300, 100, 'touch', 8);
    let fs = src.poll();
    expect(fs.map((f) => [f.id, f.source, f.pinchRatio])).toEqual([
      ['mouse', 'touch', 0],
      ['touch2', 'touch', 0],
    ]);
    // Each finger moves its own hand.
    fire('pointermove', 350, 120, 'touch', 8);
    fire('pointermove', 90, 100, 'touch', 7);
    fs = src.poll();
    expect(fs[0].cursor).toEqual({ x: 90, y: 100 });
    expect(fs[1].cursor).toEqual({ x: 350, y: 120 });
    // Lifting the second finger leaves the first one pinching.
    fire('pointerup', 350, 120, 'touch', 8);
    fs = src.poll();
    expect(fs.map((f) => f.id)).toEqual(['mouse']);
    expect(fs[0].pinchRatio).toBe(0);
    fire('pointerup', 90, 100, 'touch', 7);
    expect(src.poll()).toEqual([]);
  });
});
