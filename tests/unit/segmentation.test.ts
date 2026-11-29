import { describe, it, expect } from 'vitest';
import { maskToRgba, smoothMask, MASK_KEEP } from '../../src/render/segmentation';

describe('segmentation mask processing (spec 07 §2)', () => {
  it('temporal smoothing blends 0.6 with the previous mask', () => {
    const prev = new Float32Array([0, 1, 0.5]);
    const out = smoothMask(prev, new Float32Array([1, 0, 0.5]));
    expect(out[0]).toBeCloseTo(1 - MASK_KEEP);
    expect(out[1]).toBeCloseTo(MASK_KEEP);
    expect(out[2]).toBeCloseTo(0.5);
    // First mask (or a size change) is taken as is.
    expect([...smoothMask(null, new Float32Array([0.2]))][0]).toBeCloseTo(0.2);
    expect(smoothMask(new Float32Array(2), new Float32Array([1, 1, 1])).length).toBe(3);
  });

  it('a jumpy mask settles: a pixel flickering 0/1 stays mid-range instead of popping', () => {
    let m: Float32Array | null = null;
    const seen: number[] = [];
    for (let i = 0; i < 40; i++) {
      m = smoothMask(m, new Float32Array([i % 2]));
      if (i > 20) seen.push(m[0]);
    }
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(0.3);
  });

  it('confidence → alpha', () => {
    const px = maskToRgba(new Float32Array([0, 0.5, 1, 2]));
    expect([px[3], px[7], px[11], px[15]]).toEqual([0, 128, 255, 255]);
    expect(px[0]).toBe(255);
  });
});
