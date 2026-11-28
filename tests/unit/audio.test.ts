import { describe, it, expect } from 'vitest';
import { dominantHz, levelFromRms, pitchHue, ringInterval, rms, SPEAK_LEVEL } from '../../src/audio/analysis';
import { SoundRings } from '../../src/audio/soundRings';

const SR = 48000;
const FFT = 2048;

function sine(hz: number, amp: number, n = FFT): Float32Array {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = amp * Math.sin((2 * Math.PI * hz * i) / SR);
  return a;
}

/** dB magnitude spectrum (Hann window, naive DFT over the analyser's 1024 bins). */
function spectrum(td: Float32Array): Float32Array {
  const n = td.length;
  const out = new Float32Array(n / 2);
  for (let k = 0; k < n / 2; k++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
      const a = (2 * Math.PI * k * i) / n;
      re += td[i] * w * Math.cos(a);
      im -= td[i] * w * Math.sin(a);
    }
    out[k] = 20 * Math.log10(Math.hypot(re, im) / n + 1e-12);
  }
  return out;
}

describe('audio level math', () => {
  it('RMS of a sine is amp/√2', () => {
    expect(rms(sine(440, 0.5))).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(rms(new Float32Array(0))).toBe(0);
  });
  it('level maps −60 dBFS → 0 and −15 dBFS → 1, monotonic', () => {
    expect(levelFromRms(0.001)).toBeCloseTo(0, 3);
    expect(levelFromRms(10 ** (-15 / 20))).toBeCloseTo(1, 3);
    expect(levelFromRms(1)).toBe(1);
    expect(levelFromRms(0)).toBe(0);
    expect(levelFromRms(0.01)).toBeLessThan(levelFromRms(0.05));
  });
  it('silence is below the speaking threshold, normal speech above', () => {
    expect(levelFromRms(rms(sine(200, 0.0005)))).toBeLessThan(SPEAK_LEVEL);
    expect(levelFromRms(rms(sine(200, 0.1)))).toBeGreaterThan(SPEAK_LEVEL);
  });
});

describe('pitch math', () => {
  for (const hz of [110, 220, 440, 880]) {
    it(`dominantHz finds ${hz} Hz within 3 %`, () => {
      const f = dominantHz(spectrum(sine(hz, 0.3)), SR, FFT);
      expect(Math.abs(f - hz)).toBeLessThan(hz * 0.03);
    });
  }
  it('ignores energy below 80 Hz', () => {
    const td = sine(20, 0.2).map((v, i) => v + 0.1 * Math.sin((2 * Math.PI * 300 * i) / SR));
    const f = dominantHz(spectrum(td), SR, FFT);
    expect(Math.abs(f - 300)).toBeLessThan(10);
  });
  it('higher pitch → rings closer together, clamped 40–260 ms', () => {
    expect(ringInterval(200)).toBeCloseTo(180);
    expect(ringInterval(100)).toBeGreaterThan(ringInterval(400));
    expect(ringInterval(10)).toBe(260);
    expect(ringInterval(5000)).toBe(40);
  });
  it('hue goes 0 (80 Hz) → 260 (1200 Hz)', () => {
    expect(pitchHue(80)).toBeCloseTo(0);
    expect(pitchHue(1200)).toBeCloseTo(260);
    expect(pitchHue(300)).toBeGreaterThan(pitchHue(150));
  });
});

describe('SoundRings', () => {
  const audio = (hz: number, amp: number) => {
    const td = sine(hz, amp);
    return { td, fd: spectrum(td), sampleRate: SR, fftSize: FFT };
  };
  it('emits rings at the pitch interval while speaking, none in silence; rings grow and expire', () => {
    const s = new SoundRings();
    const loud = audio(440, 0.3);
    let now = 0;
    for (let i = 0; i < 60; i++) s.update((now += 1000 / 60), 1 / 60, loud);
    const n = s.rings.length;
    expect(n).toBeGreaterThan(5);
    expect(s.hz).toBeGreaterThan(300);
    const quiet = audio(440, 0.0001);
    for (let i = 0; i < 30; i++) s.update((now += 1000 / 60), 1 / 60, quiet);
    expect(s.rings.length).toBeLessThanOrEqual(n);
    for (let i = 0; i < 600; i++) s.update((now += 1000 / 60), 1 / 60);
    expect(s.rings.length).toBe(0);
  });
  it('rings come from the mouth when seen recently, else the 🔊 fallback', () => {
    const s = new SoundRings();
    expect(s.source(0).mouth).toBe(false);
    s.setMouth({ x: 500, y: 300 }, 1000);
    expect(s.source(1200)).toMatchObject({ x: 500, y: 300, mouth: true });
    expect(s.source(2000).mouth).toBe(false);
  });
});
