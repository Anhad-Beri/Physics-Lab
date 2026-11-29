import type { Thing } from '../core/types';
import type { ReplayBuffer } from './replay';

/** Most bodies drawn when "all trails" is on (keeps the frame cheap). */
export const MAX_TRAILS = 40;

export interface TrailPoint {
  x: number;
  y: number;
  /** 0 (oldest) → 1 (now). */
  a: number;
}

/** A body's trail over the last `seconds` from the replay buffer, with fading alpha. */
/** Minimum spacing of trail points (stage px). */
const MIN_STEP = 2;

export function trailOf(buf: ReplayBuffer, key: string, seconds: number): TrailPoint[] {
  if (buf.size < 2) return [];
  const t1 = buf.lastTime;
  const from = buf.indexAt(t1 - seconds);
  const pts = buf.path(key, from, buf.size - 1);
  const span = Math.max(1e-6, seconds);
  // Drop points closer than MIN_STEP px to the last kept one (a body at rest would otherwise stack
  // ~600 identical points, each rasterised with round joins: the main trails cost). Keep the newest.
  const out: TrailPoint[] = [];
  let last: { x: number; y: number } | null = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const end = i === pts.length - 1;
    if (last && !end && (p.x - last.x) ** 2 + (p.y - last.y) ** 2 < MIN_STEP * MIN_STEP) continue;
    out.push({ x: p.x, y: p.y, a: Math.max(0, 1 - (t1 - p.t) / span) });
    last = p;
  }
  return out;
}

/** Which things get a trail: those flagged per object, or every moving thing when "all" is on. */
export function trailThings(things: readonly Thing[], all: boolean): Thing[] {
  const out = things.filter((t) => t.bodies.some((b) => !b.isStatic) && (all || t.data.trail === true));
  return out.slice(0, MAX_TRAILS);
}

export function thingColour(t: Thing, fallback: string): string {
  const c = t.data.color ?? t.data.colour;
  return typeof c === 'string' ? c : fallback;
}

/** Fading polyline: segments in a few alpha bands (fewer state changes than per-segment alpha). */
export function drawTrail(
  g: CanvasRenderingContext2D,
  pts: readonly TrailPoint[],
  colour: string,
  width = 3,
): void {
  if (pts.length < 2) return;
  const BANDS = 8;
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let band = 0; band < BANDS; band++) {
    const lo = band / BANDS;
    const hi = (band + 1) / BANDS;
    g.globalAlpha = 0.15 + 0.7 * hi;
    g.beginPath();
    let open = false;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i].a;
      if (a < lo || a > hi) {
        open = false;
        continue;
      }
      if (!open) g.moveTo(pts[i - 1].x, pts[i - 1].y);
      g.lineTo(pts[i].x, pts[i].y);
      open = true;
    }
    g.stroke();
  }
  g.restore();
}

/** Strobe limits (spec 04 §3). */
export const MAX_GHOSTS = 30;
export const GHOST_ALPHA = 0.35;

export interface Ghost {
  x: number;
  y: number;
  angle: number;
  /** Seconds since the first ghost shown. */
  dt: number;
  /** Every 5th ghost carries a time label. */
  label: string | null;
}

/**
 * Strobe ghosts of one body: samples every `interval` s on an absolute time grid from `start`
 * (when strobe was switched on), at most 30 (the oldest drop off once full).
 */
export function strobeGhosts(buf: ReplayBuffer, key: string, interval: number, start: number): Ghost[] {
  if (buf.size < 2 || interval <= 0) return [];
  const first = Math.max(start, buf.firstTime);
  const last = buf.lastTime;
  // Grid times start + k·interval inside [first, last].
  let k0 = Math.ceil((first - start) / interval - 1e-9);
  const k1 = Math.floor((last - start) / interval + 1e-9);
  if (k1 - k0 + 1 > MAX_GHOSTS) k0 = k1 - MAX_GHOSTS + 1;
  const out: Ghost[] = [];
  for (let k = k0; k <= k1; k++) {
    const t = start + k * interval;
    const i = buf.indexAt(t);
    const s = buf.sample(i, key);
    if (!s) continue;
    const dt = (k - k0) * interval;
    const n = k - k0;
    out.push({ x: s.x, y: s.y, angle: s.angle, dt, label: n % 5 === 0 ? `${+dt.toFixed(2)} s` : null });
  }
  return out;
}
