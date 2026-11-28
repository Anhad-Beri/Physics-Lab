import { clamp } from '../core/math';

/** RMS of a time-domain buffer (−1…1 samples). */
export function rms(td: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
  return td.length ? Math.sqrt(sum / td.length) : 0;
}

/** Loudness 0–1: −60 dBFS → 0, −15 dBFS → 1 (prototype mapping). */
export function levelFromRms(r: number): number {
  return clamp((20 * Math.log10(r + 1e-9) + 60) / 45, 0, 1);
}

/** Speaking threshold: below this level no rings and no pitch update. */
export const SPEAK_LEVEL = 0.12;

/**
 * Dominant frequency (Hz) from an analyser's dB spectrum: the loudest bin between minHz and maxHz,
 * refined with parabolic interpolation over the neighbouring bins.
 */
export function dominantHz(
  fd: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  minHz = 80,
  maxHz = 2000,
): number {
  const binHz = sampleRate / fftSize;
  const lo = Math.max(1, Math.floor(minHz / binHz));
  const hi = Math.min(fd.length - 2, Math.ceil(maxHz / binHz));
  let best = -Infinity;
  let bi = lo;
  for (let i = lo; i <= hi; i++) {
    if (fd[i] > best) {
      best = fd[i];
      bi = i;
    }
  }
  const a = fd[bi - 1];
  const b = fd[bi];
  const c = fd[bi + 1];
  const den = a - 2 * b + c;
  const off = Number.isFinite(den) && den !== 0 ? clamp((0.5 * (a - c)) / den, -0.5, 0.5) : 0;
  return (bi + off) * binHz;
}

/** ms between rings: higher pitch → rings closer together (prototype: 36000 / Hz, 40–260 ms). */
export function ringInterval(hz: number): number {
  return clamp(36000 / Math.max(1, hz), 40, 260);
}

/** Hue 0–260 on a log scale from 80 Hz (red) to 1200 Hz (violet). */
export function pitchHue(hz: number): number {
  return clamp((Math.log2(Math.max(1, hz)) - Math.log2(80)) / (Math.log2(1200) - Math.log2(80)), 0, 1) * 260;
}

/** Exponential smoothing helper. */
export const smooth = (prev: number, next: number, k: number): number => prev + (next - prev) * k;
