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
export function trailOf(buf: ReplayBuffer, key: string, seconds: number): TrailPoint[] {
  if (buf.size < 2) return [];
  const t1 = buf.lastTime;
  const from = buf.indexAt(t1 - seconds);
  const pts = buf.path(key, from, buf.size - 1);
  const span = Math.max(1e-6, seconds);
  return pts.map((p) => ({ x: p.x, y: p.y, a: Math.max(0, 1 - (t1 - p.t) / span) }));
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
