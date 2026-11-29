import { describe, it, expect } from 'vitest';
import {
  firstActivityMs,
  fmtTrimTime,
  keyTimesMs,
  remux,
  selectionMs,
  selectTrim,
  shiftedChunks,
  snapIn,
  type TrimChunk,
} from '../../src/recording/trim';
import { parseMp4 } from '../fixtures/mp4';

/** A fake take: 30 fps video (keyframe every 1 s) + 48 kHz AAC (1024-sample frames), from t0 µs. */
function take(seconds: number, t0 = 5_000_000): TrimChunk[] {
  const out: TrimChunk[] = [];
  const frames = Math.round(seconds * 30);
  for (let i = 0; i < frames; i++)
    out.push({
      kind: 'video',
      timestamp: t0 + Math.round((i * 1e6) / 30),
      duration: 0,
      key: i % 30 === 0,
      data: new Uint8Array([0, 0, 0, 2, i % 30 === 0 ? 0x65 : 0x41, i & 0xff]),
    });
  const aDur = (1024 / 48000) * 1e6;
  for (let i = 0; i * aDur < seconds * 1e6; i++)
    out.push({
      kind: 'audio',
      timestamp: t0 + Math.round(i * aDur),
      duration: Math.round(aDur),
      key: true,
      data: new Uint8Array([0x21, 0x10, i & 0xff]),
    });
  return out.sort((a, b) => a.timestamp - b.timestamp);
}

// Minimal avcC (baseline 3.0, one SPS, one PPS) and AAC-LC 48 kHz mono AudioSpecificConfig.
const avcC = new Uint8Array([1, 0x42, 0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0, 0x1e, 1, 0, 2, 0x68, 0xce]);
const asc = new Uint8Array([0x11, 0x88]);
const tracks = {
  video: { codec: 'avc1.42001e', description: avcC, codedWidth: 640, codedHeight: 360 },
  audio: { codec: 'mp4a.40.2', description: asc, sampleRate: 48000, numberOfChannels: 1 },
};

describe('trim selection (spec 06 §6)', () => {
  const c = take(8);

  it('keyframes on the 1 s grid, relative to the take start', () => {
    expect(keyTimesMs(c)).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000]);
    expect(snapIn([0, 1000, 2000], 1999)).toBe(1000);
    expect(snapIn([0, 1000, 2000], 2000)).toBe(2000);
    expect(snapIn([0, 1000], -5)).toBe(0);
  });

  it('IN snaps back to the keyframe; video and audio stay inside [IN, OUT)', () => {
    const s = selectTrim(c, 2_400, 6_000)!;
    expect(s.inMs).toBe(2_000);
    expect(s.video[0].key).toBe(true);
    expect((s.video[0].timestamp - 5_000_000) / 1000).toBe(2_000);
    expect(s.video.length).toBe(120);
    expect(s.audio.every((a) => a.timestamp >= s.startUs && a.timestamp < 5_000_000 + 6_000_000)).toBe(true);
    expect(selectionMs(s)).toBeCloseTo(4_000, -1);
    expect(fmtTrimTime(s.inMs)).toBe('0:02.0');
    expect(fmtTrimTime(72_340)).toBe('1:12.3');
  });

  it('empty or backwards ranges give no selection', () => {
    expect(selectTrim(c, 5_000, 5_000)).toBeNull();
    expect(selectTrim(c, 6_500, 6_100)).toBeNull();
    expect(selectTrim([], 0, 1000)).toBeNull();
  });

  it('shifted chunks start at 0 and can be trimmed again', () => {
    const s = selectTrim(c, 2_000, 6_000)!;
    const again = shiftedChunks(s);
    expect(again[0].timestamp).toBe(0);
    expect(keyTimesMs(again)).toEqual([0, 1000, 2000, 3000]);
    const s2 = selectTrim(again, 1_500, 3_000)!;
    expect(s2.inMs).toBe(1_000);
  });

  it('"cut beginning" finds the first interaction or speech', () => {
    expect(
      firstActivityMs([
        { t: 0, type: 'start' },
        { t: 800, type: 'layout' },
        { t: 4_200, type: 'release' },
      ]),
    ).toBe(3_700);
    expect(firstActivityMs([{ t: 0, type: 'start' }], [2_000])).toBe(1_500);
    expect(firstActivityMs([{ t: 0, type: 'start' }])).toBeNull();
  });
});

describe('re-mux without re-encoding', () => {
  it('trim 2–6 s of an 8 s take → a valid MP4 of ≈ 4 s with both tracks', async () => {
    const s = selectTrim(take(8), 2_000, 6_000)!;
    const mp4 = remux(s, tracks);
    const info = await parseMp4(mp4);
    expect(info.fragmented).toBe(false);
    const v = info.tracks.find((t) => t.type === 'video')!;
    const a = info.tracks.find((t) => t.type === 'audio')!;
    expect(v.codec).toMatch(/^avc1/);
    expect(v.samples).toBe(120);
    expect(a.codec).toMatch(/^mp4a/);
    expect(a.samples).toBeGreaterThan(180);
    expect(info.duration).toBeGreaterThan(3.8);
    expect(info.duration).toBeLessThan(4.2);
  });

  it('video-only takes re-mux too; missing config is an error', async () => {
    const s = selectTrim(
      take(3).filter((x) => x.kind === 'video'),
      0,
      3_000,
    )!;
    const info = await parseMp4(remux(s, { video: tracks.video }));
    expect(info.tracks.map((t) => t.type)).toEqual(['video']);
    expect(() => remux(s, {})).toThrow(/video track config/);
  });
});
