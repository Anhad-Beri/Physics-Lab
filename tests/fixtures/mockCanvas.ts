/** A CanvasRenderingContext2D stand-in that records calls (for draw smoke tests in Node). */
export function mockCtx(): CanvasRenderingContext2D & { calls: string[] } {
  const calls: string[] = [];
  const gradient = { addColorStop: () => {} };
  const target: Record<string, unknown> = {
    calls,
    canvas: { width: 1600, height: 900 },
    measureText: (s: string) => ({ width: s.length * 7 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => ({}),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    isPointInPath: () => false,
  };
  return new Proxy(target, {
    get(t, k: string) {
      if (k in t) return t[k];
      return (...args: unknown[]) => {
        calls.push(k);
        void args;
      };
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D & { calls: string[] };
}
