/** Pure preflight checks (spec 09 §3). Each returns a traffic-light level and a short hint. */
export type CheckLevel = 'ok' | 'warn' | 'bad' | 'pending';

export interface CheckResult {
  level: CheckLevel;
  text: string;
  /** Optional action the panel can offer (e.g. lighting boost). */
  action?: 'boost';
}

const GB = 1024 ** 3;
const MB = 1024 ** 2;

/** Mean Rec.601 luma of RGBA pixels (0–255). */
export function meanLuma(px: ArrayLike<number>): number {
  let s = 0;
  let n = 0;
  for (let i = 0; i + 2 < px.length; i += 4) {
    s += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    n++;
  }
  return n ? s / n : 0;
}

export function lightCheck(luma: number | null): CheckResult {
  if (luma === null) return { level: 'pending', text: 'Waiting for the camera…' };
  const v = Math.round(luma);
  if (luma >= 70) return { level: 'ok', text: `Good light (${v})` };
  if (luma >= 50)
    return { level: 'warn', text: `A bit dark (${v}): turn on a light or face a window`, action: 'boost' };
  return { level: 'bad', text: `Too dark (${v}): turn on a light or face a window`, action: 'boost' };
}

/** Normalised face box (0–1 of the video frame). */
export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function framingCheck(
  face: FaceBox | null,
  detector: 'ready' | 'loading' | 'unavailable',
): CheckResult {
  if (detector === 'unavailable')
    return { level: 'warn', text: 'Face check unavailable: line yourself up with the guide' };
  if (detector === 'loading') return { level: 'pending', text: 'Looking for your face…' };
  if (!face) return { level: 'bad', text: 'No face found: sit in front of the camera' };
  const cx = face.x + face.w / 2;
  const cy = face.y + face.h / 2;
  if (face.w > 0.5) return { level: 'warn', text: 'Too close: move back so your hands fit in the frame' };
  if (face.w < 0.08) return { level: 'warn', text: 'Too far: move closer to the camera' };
  if (cx < 0.3 || cx > 0.7) return { level: 'warn', text: 'Move towards the centre of the frame' };
  if (cy < 0.15 || cy > 0.6)
    return { level: 'warn', text: cy < 0.15 ? 'Tilt the camera up a little' : 'Raise the camera a little' };
  return { level: 'ok', text: 'Well framed' };
}

/** Hand detection scores in the last 2 s (only while hands are raised). */
export function handCheck(scores: number[], tracking: boolean): CheckResult {
  if (!tracking) return { level: 'warn', text: 'Hand tracking is off (mouse mode)' };
  if (!scores.length) return { level: 'pending', text: 'Raise your hands to test tracking' };
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  const pct = Math.round(avg * 100);
  if (avg >= 0.8) return { level: 'ok', text: `Hands tracked well (${pct} %)` };
  if (avg >= 0.6) return { level: 'warn', text: `Hands tracked unsteadily (${pct} %): more light helps` };
  return { level: 'bad', text: `Hands hard to track (${pct} %): more light, plain background` };
}

export interface MicState {
  available: boolean;
  /** Current level 0–1. */
  level: number;
  /** ms since the level last crossed the speaking threshold (Infinity = never). */
  silentMs: number;
}

export function micCheck(m: MicState): CheckResult {
  if (!m.available) return { level: 'bad', text: 'Microphone blocked or missing: the video will be silent' };
  if (m.silentMs === 0 || m.silentMs < 3000) return { level: 'ok', text: 'Microphone working' };
  return { level: 'bad', text: 'No sound for 3 s: say something, or check the mic' };
}

export function storageCheck(est: { quota?: number; usage?: number } | null): CheckResult {
  if (!est || est.quota === undefined) return { level: 'warn', text: 'Free space unknown' };
  const free = Math.max(0, est.quota - (est.usage ?? 0));
  const label = free >= GB ? `${(free / GB).toFixed(1)} GB free` : `${Math.round(free / MB)} MB free`;
  if (free < 500 * MB) return { level: 'bad', text: `${label}: only a few minutes of video fit` };
  if (free < 2 * GB) return { level: 'warn', text: `${label}: long recordings may not fit` };
  return { level: 'ok', text: label };
}

/** Rough minutes of video that fit (bitrate in bits/s). */
export function minutesThatFit(freeBytes: number, bitrate: number): number {
  return Math.floor((freeBytes * 8) / bitrate / 60);
}

export const LEVEL_ICON: Record<CheckLevel, string> = { ok: '🟢', warn: '🟡', bad: '🔴', pending: '⚪' };
