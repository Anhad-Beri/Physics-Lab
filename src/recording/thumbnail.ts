import type { Theme } from '../core/types';
import type { TakeEvent } from './eventLog';

/**
 * Thumbnail (spec 06 §7): candidate frames 1 s after each release / replay / predict reveal, plus the
 * moment of highest total kinetic energy; 4 shown. The chosen frame gets the title in big type with
 * the theme colours, exported as PNG at 1280×720 (or 1080×1920 for vertical takes).
 */
export const THUMB_COUNT = 4;
const AFTER_MS = 1000;
const MIN_GAP_MS = 1500;

export interface ThumbCandidate {
  t: number;
  why: 'release' | 'replay' | 'reveal' | 'energy' | 'spread';
}

export function thumbnailTimes(
  events: readonly TakeEvent[],
  durationMs: number,
  count = THUMB_COUNT,
): ThumbCandidate[] {
  const last = Math.max(0, durationMs - 200);
  const clampT = (t: number) => Math.max(0, Math.min(last, t));
  const raw: ThumbCandidate[] = [];
  // The most energetic moment first: it is usually the best action shot.
  let best: TakeEvent | null = null;
  for (const e of events) if (e.type === 'ke' && (!best || Number(e.data.E) > Number(best.data.E))) best = e;
  if (best && Number(best.data.E) > 0) raw.push({ t: clampT(best.t), why: 'energy' });
  for (const e of events) {
    if (e.type === 'release') raw.push({ t: clampT(e.t + AFTER_MS), why: 'release' });
    else if (e.type === 'replay') raw.push({ t: clampT(e.t + AFTER_MS), why: 'replay' });
    else if (e.type === 'reveal') raw.push({ t: clampT(e.t + AFTER_MS), why: 'reveal' });
  }
  const out: ThumbCandidate[] = [];
  const far = (t: number) => out.every((c) => Math.abs(c.t - t) >= MIN_GAP_MS);
  for (const c of raw) if (out.length < count && far(c.t)) out.push(c);
  // Too few events: fill with evenly spread frames (ignoring the gap only when the take is short).
  const spread = Array.from({ length: count }, (_, i) => clampT((durationMs * (i + 1)) / (count + 1)));
  for (const t of spread) if (out.length < count && far(t)) out.push({ t, why: 'spread' });
  for (const t of spread)
    if (out.length < count && !out.some((c) => c.t === t)) out.push({ t, why: 'spread' });
  return out.slice(0, count).sort((a, b) => a.t - b.t);
}

export const thumbSize = (vertical: boolean) => (vertical ? { w: 1080, h: 1920 } : { w: 1280, h: 720 });

/** Cover-fit a source frame into the canvas, then draw the title band. */
export function drawThumbnail(
  g: CanvasRenderingContext2D,
  src: CanvasImageSource & { videoWidth?: number; videoHeight?: number; width?: number; height?: number },
  w: number,
  h: number,
  title: string,
  theme: Pick<Theme, 'bg' | 'text' | 'accent'>,
): void {
  const sw = Number(src.videoWidth ?? src.width ?? w) || w;
  const sh = Number(src.videoHeight ?? src.height ?? h) || h;
  const k = Math.max(w / sw, h / sh);
  g.fillStyle = theme.bg;
  g.fillRect(0, 0, w, h);
  g.drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
  const t = title.trim();
  if (!t) return;
  const size = Math.round(Math.min(w, h) * 0.11);
  g.save();
  g.font = `800 ${size}px system-ui, sans-serif`;
  const lines = wrapWords(g, t, w * 0.86).slice(0, 3);
  const lh = size * 1.12;
  const band = lines.length * lh + size * 0.8;
  const y0 = h - band;
  const grad = g.createLinearGradient(0, y0 - size, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.35, 'rgba(0,0,0,0.72)');
  grad.addColorStop(1, 'rgba(0,0,0,0.85)');
  g.fillStyle = grad;
  g.fillRect(0, y0 - size, w, band + size);
  g.fillStyle = theme.accent;
  g.fillRect(w * 0.07, y0 + size * 0.1, w * 0.12, Math.max(4, size * 0.1));
  g.fillStyle = theme.text;
  g.textBaseline = 'top';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = size * 0.08;
  lines.forEach((l, i) => {
    const y = y0 + size * 0.35 + i * lh;
    g.strokeText(l, w * 0.07, y);
    g.fillText(l, w * 0.07, y);
  });
  g.restore();
}

function wrapWords(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (line && g.measureText(test).width > maxW) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** PNG width/height from the IHDR chunk (tests and sanity checks). */
export function pngSize(bytes: Uint8Array): { w: number; h: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { w: dv.getUint32(16), h: dv.getUint32(20) };
}
