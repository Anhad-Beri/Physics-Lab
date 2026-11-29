import type { Vec } from '../core/types';
import { STAGE_H, STAGE_W } from '../core/units';
import { levelFromRms, pitchHue, ringInterval, rms, smooth, SPEAK_LEVEL, dominantHz } from './analysis';

export interface Ring {
  x: number;
  y: number;
  r: number;
  a: number;
  hue: number;
  max: number;
}

/** Ring growth (px per real second) and caps (prototype). */
export const RING_GROW = 360;
const GROW = RING_GROW;
const MAX_RINGS = 120;

/** Sound-ring model (prototype logic): loudness → ring strength, pitch → ring spacing and colour. */
export class SoundRings {
  rings: Ring[] = [];
  level = 0;
  hz = 220;
  lastEmit = -1e9;
  /** Last time-domain samples for the oscilloscope (downsampled). */
  scope: number[] = [];
  /** Mouth position (stage px) and when it was last seen. */
  mouth: Vec & { seen: number } = { x: 0, y: 0, seen: -1e9 };
  readonly fallback: Vec = { x: STAGE_W * 0.22, y: STAGE_H * 0.45 };

  source(now: number): Vec & { mouth: boolean } {
    return now - this.mouth.seen < 800
      ? { x: this.mouth.x, y: this.mouth.y, mouth: true }
      : { ...this.fallback, mouth: false };
  }

  setMouth(p: Vec, now: number): void {
    if (now - this.mouth.seen > 500) this.mouth = { ...p, seen: now };
    else this.mouth = { x: smooth(this.mouth.x, p.x, 0.5), y: smooth(this.mouth.y, p.y, 0.5), seen: now };
  }

  /** Advance rings by real time and, when given audio, emit new ones. */
  update(
    now: number,
    dtS: number,
    audio?: { td: Float32Array; fd: Float32Array; sampleRate: number; fftSize: number },
  ): void {
    for (const r of this.rings) r.r += GROW * dtS;
    while (this.rings.length && this.rings[0].r > this.rings[0].max) this.rings.shift();
    if (!audio) {
      this.level = smooth(this.level, 0, 0.2);
      return;
    }
    const lvl = levelFromRms(rms(audio.td));
    this.level = smooth(this.level, lvl, 0.35);
    const step = Math.max(1, Math.floor(audio.td.length / 96));
    this.scope = [];
    for (let i = 0; i < audio.td.length; i += step) this.scope.push(audio.td[i]);
    if (lvl <= SPEAK_LEVEL) return;
    this.hz = smooth(this.hz, dominantHz(audio.fd, audio.sampleRate, audio.fftSize), 0.3);
    if (now - this.lastEmit > ringInterval(this.hz)) {
      this.lastEmit = now;
      const s = this.source(now);
      this.rings.push({
        x: s.x,
        y: s.y,
        r: 8,
        a: lvl,
        hue: pitchHue(this.hz),
        max: Math.hypot(STAGE_W, STAGE_H) * 0.6,
      });
      if (this.rings.length > MAX_RINGS) this.rings.shift();
    }
  }

  clear(): void {
    this.rings = [];
    this.level = 0;
    this.scope = [];
  }
}

/** Draw rings, the source icon and the level/pitch readout with a tiny oscilloscope. */
export function drawSoundRings(
  c: CanvasRenderingContext2D,
  s: SoundRings,
  now: number,
  accent: string,
): void {
  for (const r of s.rings) {
    const life = 1 - r.r / r.max;
    if (life <= 0) continue;
    c.beginPath();
    c.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    c.strokeStyle = `hsla(${r.hue.toFixed(0)},90%,65%,${(r.a * life * 0.95).toFixed(3)})`;
    c.lineWidth = 2 + r.a * 6;
    c.stroke();
  }
  const src = s.source(now);
  if (!src.mouth) {
    c.font = '36px serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('🔊', src.x, src.y);
  }
  // Readout box: Hz, loudness bars, oscilloscope.
  const x = src.x + 46;
  const y = src.y - 96;
  const w = 168;
  const h = 70;
  c.save();
  c.fillStyle = 'rgba(8,11,20,.78)';
  c.strokeStyle = 'rgba(255,255,255,.14)';
  c.lineWidth = 1;
  c.beginPath();
  c.roundRect(x, y, w, h, 10);
  c.fill();
  c.stroke();
  c.font = '600 12.5px ui-monospace, Menlo, monospace';
  c.textAlign = 'left';
  c.textBaseline = 'top';
  c.fillStyle = accent;
  c.fillText(`≈ ${Math.round(s.hz)} Hz`, x + 10, y + 8);
  const bars = Math.round(s.level * 10);
  c.fillStyle = '#eef1f7';
  c.fillText(`loud ${'▮'.repeat(bars)}${'▯'.repeat(10 - bars)}`, x + 10, y + 24);
  if (s.scope.length > 1) {
    c.beginPath();
    const sx = (w - 20) / (s.scope.length - 1);
    s.scope.forEach((v, i) => {
      const px = x + 10 + i * sx;
      const py = y + 54 - Math.max(-1, Math.min(1, v * 3)) * 10;
      if (i) c.lineTo(px, py);
      else c.moveTo(px, py);
    });
    c.strokeStyle = accent;
    c.lineWidth = 1.5;
    c.stroke();
  }
  c.restore();
}
