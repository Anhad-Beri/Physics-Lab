import type { FinishedStroke } from '../drawing/strokes';
import type { App } from './App';

/**
 * Solid pen (spec 03 §5–6): an open stroke becomes a static track. Closed shapes become objects
 * (T047 registers `app.closedShapeHandler`).
 */
export function setupSolid(app: App): void {
  app.strokeHandlers.set('solid', (s) => drawSolid(app, s));
}

/** End points within this distance (px) make a stroke "closed". */
export const CLOSE_GAP = 30;

export function isClosed(pts: readonly { x: number; y: number }[], length: number): boolean {
  if (pts.length < 4) return false;
  const a = pts[0];
  const b = pts[pts.length - 1];
  return Math.hypot(b.x - a.x, b.y - a.y) < Math.max(CLOSE_GAP, length * 0.08) && length > 120;
}

export function drawSolid(app: App, s: FinishedStroke): void {
  if (isClosed(s.points, s.length) && app.closedShapeHandler?.(s)) return;
  const t = app.lab.add('track', s.points[0], { points: s.points });
  app.select(t.id);
}
