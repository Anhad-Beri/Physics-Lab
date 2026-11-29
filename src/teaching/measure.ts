import type Matter from 'matter-js';
import type { Thing, Vec } from '../core/types';
import { PX_PER_M } from '../core/units';

/** Snap radius for ruler ends and protractor points (spec 04 §9). */
export const SNAP_PX = 12;

/** Distance between two stage points in metres. */
export function distM(a: Vec, b: Vec): number {
  return Math.hypot(b.x - a.x, b.y - a.y) / PX_PER_M;
}

/** "1.23 m" (2 decimals, spec). */
export const fmtDist = (m: number): string => `${m.toFixed(2)} m`;

export interface Tick {
  p: Vec;
  /** 0 = 0.1 m, 1 = 0.5 m, 2 = whole metre. */
  major: 0 | 1 | 2;
}

/** Tick marks every 0.1 m along a → b (including the start). */
export function rulerTicks(a: Vec, b: Vec): Tick[] {
  const L = distM(a, b);
  const n = Math.floor(L * 10 + 1e-9);
  const out: Tick[] = [];
  for (let i = 0; i <= n; i++) {
    const k = i / 10 / (L || 1);
    out.push({
      p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k },
      major: i % 10 === 0 ? 2 : i % 5 === 0 ? 1 : 0,
    });
  }
  return out;
}

/** Angle at vertex v between rays v→p1 and v→p2, in degrees [0, 180]. */
export function angleDeg(v: Vec, p1: Vec, p2: Vec): number {
  const a = Math.atan2(p1.y - v.y, p1.x - v.x);
  const b = Math.atan2(p2.y - v.y, p2.x - v.x);
  let d = Math.abs(a - b);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return (d * 180) / Math.PI;
}

/** Start angle and signed sweep (radians, screen coordinates) of the smaller arc from ray 1 to ray 2. */
export function arcOf(v: Vec, p1: Vec, p2: Vec): { start: number; sweep: number } {
  const a = Math.atan2(p1.y - v.y, p1.x - v.x);
  const b = Math.atan2(p2.y - v.y, p2.x - v.x);
  let s = b - a;
  while (s > Math.PI) s -= 2 * Math.PI;
  while (s < -Math.PI) s += 2 * Math.PI;
  return { start: a, sweep: s };
}

function nearestOnSeg(p: Vec, a: Vec, b: Vec): Vec {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return { x: a.x + u * dx, y: a.y + u * dy };
}

/** Nearest point on a body's outline. */
export function nearestOnBody(b: Matter.Body, p: Vec): Vec {
  let best = { x: b.position.x, y: b.position.y };
  let bd = Infinity;
  const parts = b.parts.length > 1 ? b.parts.slice(1) : b.parts;
  for (const part of parts) {
    const v = part.vertices;
    for (let i = 0; i < v.length; i++) {
      const q = nearestOnSeg(p, v[i], v[(i + 1) % v.length]);
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
  }
  return best;
}

export interface Snap {
  p: Vec;
  kind: 'centre' | 'edge' | 'none';
  thingId?: string;
}

/**
 * Snap a point to object centres first, then to edges (outlines incl. ramp surfaces), within `r` px.
 * Things listed in `skip` (e.g. the ruler being edited) are ignored; measurement things never snap.
 */
export function snapPoint(p: Vec, things: readonly Thing[], r = SNAP_PX, skip?: string): Snap {
  let best: Snap = { p, kind: 'none' };
  let bd = r;
  const pool = things.filter((t) => t.id !== skip && !t.hidden && t.bodies.length > 0);
  for (const t of pool)
    for (const b of t.bodies) {
      const d = Math.hypot(b.position.x - p.x, b.position.y - p.y);
      if (d <= bd) {
        bd = d;
        best = { p: { x: b.position.x, y: b.position.y }, kind: 'centre', thingId: t.id };
      }
    }
  if (best.kind === 'centre') return best;
  for (const t of pool)
    for (const b of t.bodies) {
      const q = nearestOnBody(b, p);
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= bd) {
        bd = d;
        best = { p: q, kind: 'edge', thingId: t.id };
      }
    }
  return best;
}
