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
  const fire = (t: string, x: number, y: number) =>
    ls.get(t)!({
      clientX: x,
      clientY: y,
      button: 0,
      pointerType: 'mouse',
      pointerId: 1,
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
});
