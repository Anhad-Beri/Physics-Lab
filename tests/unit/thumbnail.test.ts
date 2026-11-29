import { describe, it, expect } from 'vitest';
import { pngSize, thumbnailTimes, thumbSize, THUMB_COUNT } from '../../src/recording/thumbnail';
import type { TakeEvent } from '../../src/recording/eventLog';

const ev = (t: number, type: TakeEvent['type'], data: Record<string, unknown> = {}): TakeEvent => ({
  t,
  type,
  data,
});

describe('thumbnail candidates (spec 06 §7)', () => {
  it('max kinetic energy first, then 1 s after releases / replays / reveals; 4 at most', () => {
    const events = [
      ev(0, 'start'),
      ev(2_000, 'release'),
      ev(3_000, 'ke', { E: 1 }),
      ev(6_500, 'ke', { E: 9 }),
      ev(9_000, 'ke', { E: 4 }),
      ev(12_000, 'reveal'),
      ev(20_000, 'replay'),
      ev(25_000, 'release'),
      ev(26_000, 'release'),
    ];
    const c = thumbnailTimes(events, 30_000);
    expect(c).toHaveLength(THUMB_COUNT);
    expect(c.map((x) => [x.t, x.why])).toEqual([
      [3_000, 'release'],
      [6_500, 'energy'],
      [13_000, 'reveal'],
      [21_000, 'replay'],
    ]);
  });

  it('candidates are at least 1.5 s apart and inside the take', () => {
    const c = thumbnailTimes([ev(1_000, 'release'), ev(1_500, 'release'), ev(9_900, 'release')], 10_000);
    for (let i = 1; i < c.length; i++) expect(c[i].t - c[i - 1].t).toBeGreaterThanOrEqual(1_500);
    expect(Math.max(...c.map((x) => x.t))).toBeLessThanOrEqual(9_800);
    expect(c.length).toBe(4);
  });

  it('no events → evenly spread frames; very short takes still give frames', () => {
    expect(thumbnailTimes([], 10_000).map((x) => x.t)).toEqual([2_000, 4_000, 6_000, 8_000]);
    const short = thumbnailTimes([], 2_000);
    expect(short).toHaveLength(4);
    expect(short.every((x) => x.t >= 0 && x.t <= 1_800)).toBe(true);
    expect(thumbnailTimes([], 0).every((x) => x.t === 0)).toBe(true);
  });

  it('sizes and the PNG header reader', () => {
    expect(thumbSize(false)).toEqual({ w: 1280, h: 720 });
    expect(thumbSize(true)).toEqual({ w: 1080, h: 1920 });
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(png.buffer).setUint32(16, 1280);
    new DataView(png.buffer).setUint32(20, 720);
    expect(pngSize(png)).toEqual({ w: 1280, h: 720 });
    expect(pngSize(new Uint8Array(10))).toBeNull();
  });
});
