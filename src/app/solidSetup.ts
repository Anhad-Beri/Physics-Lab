import { centroid, closeStroke } from '../drawing/polygon';
import type { FinishedStroke } from '../drawing/strokes';
import { blobProblem } from '../equipment/blob';
import type { App } from './App';

/**
 * Solid pen (spec 03 §5–6): an open stroke becomes a static track; a closed one (end near the start,
 * or the path crosses itself) becomes a dynamic object that spawns hovering. The shape recognizer
 * (T048) gets first look through `app.closedShapeHandler`.
 */
export function setupSolid(app: App): void {
  app.strokeHandlers.set('solid', (s) => drawSolid(app, s));
}

export function drawSolid(app: App, s: FinishedStroke): void {
  const poly = closeStroke(s.points) ?? closeStroke(s.raw);
  if (poly) {
    if (app.closedShapeHandler?.(s, poly)) return;
    makeShape(app, poly);
    return;
  }
  const t = app.lab.add('track', s.points[0], { points: s.points });
  app.select(t.id);
}

/** Closed outline → dynamic drawn object (hovering until grabbed), or a toast saying why not. */
export function makeShape(app: App, outline: { x: number; y: number }[]): boolean {
  const problem = blobProblem(outline);
  if (problem) {
    app.toast(problem, 'warn');
    return false;
  }
  const t = app.lab.add('blob', centroid(outline), { outline, hover: true });
  app.select(t.id);
  return true;
}
