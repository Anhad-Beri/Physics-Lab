import type { Vec } from '../core/types';
import { pathLength } from './smoothing';

/** Above this straightness (endpoint distance / path length) an arrow snaps straight (spec 03 §3). */
export const STRAIGHT_SNAP = 0.9;

export function straightness(pts: readonly Vec[]): number {
  const L = pathLength(pts);
  if (L === 0 || pts.length < 2) return 1;
  const a = pts[0];
  const b = pts[pts.length - 1];
  return Math.hypot(b.x - a.x, b.y - a.y) / L;
}

/** Arrow geometry from a processed stroke: a straight 2-point arrow or the curved path itself. */
export function arrowFromStroke(pts: readonly Vec[]): { points: Vec[]; straight: boolean } {
  if (straightness(pts) > STRAIGHT_SNAP)
    return { points: [{ ...pts[0] }, { ...pts[pts.length - 1] }], straight: true };
  return { points: pts.map((p) => ({ ...p })), straight: false };
}

/**
 * Arrowhead at the end of a polyline: two barbs. Direction comes from a point ~head length back
 * along the path (so wobbly last segments on curved arrows still point sensibly).
 */
export function arrowHead(pts: readonly Vec[], width: number): [Vec, Vec, Vec] | null {
  if (pts.length < 2) return null;
  const tip = pts[pts.length - 1];
  const len = Math.max(14, width * 3.5);
  let back = pts[pts.length - 2];
  let acc = 0;
  for (let i = pts.length - 1; i > 0; i--) {
    acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    back = pts[i - 1];
    if (acc >= len * 0.8) break;
  }
  const ang = Math.atan2(tip.y - back.y, tip.x - back.x);
  const spread = Math.PI / 7;
  return [
    { x: tip.x - len * Math.cos(ang - spread), y: tip.y - len * Math.sin(ang - spread) },
    { ...tip },
    { x: tip.x - len * Math.cos(ang + spread), y: tip.y - len * Math.sin(ang + spread) },
  ];
}
