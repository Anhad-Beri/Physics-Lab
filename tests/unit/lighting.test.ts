import { describe, it, expect } from 'vitest';
import { autoBrightness, lightingFilter, meanLuma, AUTO_LUMA_TARGET } from '../../src/render/lighting';

describe('lighting boost (spec 07 §2)', () => {
  it('auto brightness brings mean luma toward 120, clamped', () => {
    expect(autoBrightness(AUTO_LUMA_TARGET)).toBe(1);
    expect(autoBrightness(60)).toBe(2);
    expect(autoBrightness(10)).toBe(2.2);
    expect(autoBrightness(250)).toBeCloseTo(0.6);
    expect(autoBrightness(0)).toBe(1);
  });

  it('mean luma (Rec. 601)', () => {
    expect(meanLuma(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))).toBeCloseTo(127.5);
    expect(meanLuma(new Uint8ClampedArray([255, 0, 0, 255]))).toBeCloseTo(76.2, 1);
  });

  it('filter strings', () => {
    const base = { brightness: 1, contrast: 1, saturation: 1 };
    expect(lightingFilter({ mode: 'off', ...base, brightness: 2 })).toBe('');
    expect(lightingFilter({ mode: 'manual', ...base })).toBe('');
    expect(lightingFilter({ mode: 'manual', brightness: 1.5, contrast: 1.2, saturation: 0 })).toBe(
      'brightness(1.500) contrast(1.200) saturate(0.000)',
    );
    expect(lightingFilter({ mode: 'auto', ...base, brightness: 0.5 }, 1.8)).toBe('brightness(1.800)');
  });
});
