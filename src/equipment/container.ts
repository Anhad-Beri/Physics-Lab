import type { EquipCtx, Thing, Vec } from '../core/types';
import { makeTrackDef, trackPoints } from './track';
import { register } from './registry';
import { DROP_R, MAX_DROPS } from './water';

/** Fill balls: r = 15 px (size 0.5 of the 30 px default), 10–30 of them (spec 03 §8). */
export const FILL_R = 15;
export const FILL_MIN = 10;
export const FILL_MAX = 30;

function distToSeg(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}

/** The container wall's lowest y below x (screen y grows down), or null when x is outside the cup. */
function floorAt(pts: readonly Vec[], x: number): number | null {
  let best: number | null = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if ((x - a.x) * (x - b.x) > 0 || a.x === b.x) continue;
    const y = a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
    if (best === null || y > best) best = y;
  }
  return best;
}

/**
 * Non-overlapping spots for balls of radius r inside the cup: rows from the bottom up to the lower rim,
 * each spot clear of the wall by r + half the wall thickness.
 */
export function fillSpots(pts: readonly Vec[], thick: number, r: number, max = FILL_MAX): Vec[] {
  const xs = pts.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const low = Math.max(...pts.map((p) => p.y));
  const rim = Math.max(pts[0].y, pts[pts.length - 1].y);
  const clear = r + thick / 2 + 2;
  const out: Vec[] = [];
  const pitch = 2 * r + 2;
  for (let y = low - clear; y > rim + r && out.length < max; y -= pitch) {
    const row = out.length;
    for (let x = minX + clear; x <= maxX - clear && out.length < max; x += 1) {
      const f = floorAt(pts, x);
      if (f === null || f < y + clear * 0.5) continue;
      const p = { x, y };
      if (pts.some((q, i) => i > 0 && distToSeg(p, pts[i - 1], q) < clear)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < pitch)) continue;
      out.push(p);
      x += pitch - 1;
    }
    if (out.length === row && row > 0) break;
  }
  return out;
}

function fillBalls(t: Thing, ctx: EquipCtx): number {
  if (!ctx.spawn) return 0;
  const thick = Number(t.data.thick) || 10;
  const spots = fillSpots(trackPoints(t), thick, FILL_R);
  const n = Math.min(FILL_MAX, spots.length);
  for (let i = 0; i < n; i++) ctx.spawn('ball', spots[i], { size: FILL_R / 30, mass: 0.1, bounce: 0.3 });
  return n;
}

/** Fill with water particles (spec 01 §5.8): up to 200 drops of r 6 inside the cup. */
function fillWater(t: Thing, ctx: EquipCtx): number {
  if (!ctx.spawn) return 0;
  const thick = Number(t.data.thick) || 10;
  const spots = fillSpots(trackPoints(t), thick, DROP_R, MAX_DROPS);
  if (spots.length) ctx.spawn('water', spots[0], { spots });
  return spots.length;
}

register(
  makeTrackDef({
    type: 'container',
    label: 'Container',
    icon: '🫙',
    synonyms: ['cup', 'bucket', 'bowl', 'beaker', 'tank'],
    colour: '#bfe9ff',
    extraProps: [
      { key: 'fillBalls', label: `Fill with balls (${FILL_MIN}–${FILL_MAX})`, kind: 'action' },
      { key: 'fillWater', label: '💧 Fill with water', kind: 'action' },
    ],
    setExtra(t, key, _v, ctx) {
      if (key === 'fillBalls') fillBalls(t, ctx);
      else if (key === 'fillWater') fillWater(t, ctx);
      else return false;
      return true;
    },
  }),
);
