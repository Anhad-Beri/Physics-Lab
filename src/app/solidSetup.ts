import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { centroid, closeStroke } from '../drawing/polygon';
import { conversionFor } from '../drawing/convert';
import { recognize } from '../drawing/recognizer';
import type { FinishedStroke } from '../drawing/strokes';
import { blobProblem } from '../equipment/blob';
import { getDef } from '../equipment/registry';
import { addBarrier, inTank } from '../equipment/waveTank';
import type { App } from './App';

/** "✨ Snapped to ball · Undo snap" chip (HTML, not recorded; fades in 4 s). */
export const snapChip = signal<{ text: string; at: { x: number; y: number }; undo: () => void } | null>(null);
let chipTimer: ReturnType<typeof setTimeout> | undefined;
export const CHIP_MS = 4000;

/**
 * Solid pen and Shape tool (spec 03 §5–7). The Shape tool always runs the recognizer; the Solid pen
 * does when "auto-snap shapes" is on. Unrecognized strokes are freeform: open → track, closed → object.
 */
export function setupSolid(app: App): void {
  app.strokeHandlers.set('solid', (s) => drawSolid(app, s, settings.value.physics.autoSnap));
  app.strokeHandlers.set('shape', (s) => drawSolid(app, s, true));
  // Container pen: any stroke becomes a static cup (spec 03 §8).
  app.strokeHandlers.set('container', (s) => {
    const t = app.lab.add('container', s.points[0], { points: s.points });
    app.select(t.id);
  });
  // Mirror pen (spec 03 §10): the stroke becomes a reflective polyline.
  app.strokeHandlers.set('mirror', (s) => {
    const at = s.points[0];
    const points = s.points.map((p) => ({ x: p.x - at.x, y: p.y - at.y }));
    const t = app.lab.add('mirror', at, { at, points });
    app.select(t.id);
  });
  // Barrier pen (spec 03 §10): inside a wave tank the stroke becomes tank walls; elsewhere it acts like Solid.
  app.strokeHandlers.set('barrier', (s) => {
    const tank = app.lab.things.find((t) => t.type === 'waveTank' && !t.hidden && inTank(t, s.points[0]));
    if (!tank) {
      drawSolid(app, s, settings.value.physics.autoSnap);
      return;
    }
    app.beforeMutate?.('barrier');
    addBarrier(tank, s.points);
    app.select(tank.id);
  });
  app.commands.register({
    name: 'undoSnap',
    label: 'Undo snap (keep my drawing)',
    keys: ['U'],
    run: () => snapChip.value?.undo(),
  });
}

export function drawSolid(app: App, s: FinishedStroke, snap: boolean): void {
  if (snap && trySnap(app, s)) return;
  freeform(app, s);
}

function freeform(app: App, s: FinishedStroke): void {
  const poly = closeStroke(s.points) ?? closeStroke(s.raw);
  if (poly) {
    makeShape(app, poly);
    return;
  }
  const t = app.lab.add('track', s.points[0], { points: s.points });
  app.select(t.id);
}

function trySnap(app: App, s: FinishedStroke): boolean {
  const conv = conversionFor(recognize(s.points), (type) => !!getDef(type));
  if (!conv) return false;
  if (conv.type === 'blob' && blobProblem(conv.params.outline as { x: number; y: number }[])) return false;
  let id: string;
  try {
    id = app.lab.add(conv.type, conv.at, conv.params).id;
  } catch {
    return false;
  }
  app.select(id);
  showChip(app, `✨ Snapped to ${conv.label}`, conv.at, () => {
    app.lab.remove(id);
    freeform(app, s);
  });
  return true;
}

function showChip(app: App, text: string, at: { x: number; y: number }, undo: () => void): void {
  clearTimeout(chipTimer);
  const client = app.input?.stageToClient(at) ?? at;
  snapChip.value = {
    text,
    at: client,
    undo: () => {
      snapChip.value = null;
      clearTimeout(chipTimer);
      undo();
    },
  };
  chipTimer = setTimeout(() => (snapChip.value = null), CHIP_MS);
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
