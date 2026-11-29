import { STAGE_H, STAGE_W } from '../core/units';
import type { Layer } from '../render/renderer';
import type { App } from './App';

/** Scene crossfade length (spec 05 §1). */
export const CROSSFADE_MS = 300;

export interface Transition {
  /** Freeze the current stage picture; it fades out over the next scene. */
  capture(): void;
  /** 0 → 1 while a crossfade runs (null when idle). */
  progress(): number | null;
}

/**
 * Scene crossfade (recorded): before a scene change the visible stage is copied to an offscreen
 * canvas, then drawn on top of the new scene with alpha falling from 1 to 0 over 300 ms (real time,
 * so it also runs while the sim is paused). Reduced motion skips it.
 */
export function setupTransition(app: App): Transition {
  let snap: HTMLCanvasElement | null = null;
  let t0 = 0;
  const progress = () => {
    if (!snap) return null;
    const p = (app.now - t0) / CROSSFADE_MS;
    if (p >= 1) {
      snap = null;
      return null;
    }
    return Math.max(0, p);
  };
  const tr: Transition = {
    capture() {
      const src = app.stageCanvas;
      if (!src || app.reducedMotion || typeof document === 'undefined') return;
      const c = document.createElement('canvas');
      // Half resolution is plenty for a 300 ms fade.
      c.width = STAGE_W / 2;
      c.height = STAGE_H / 2;
      const g = c.getContext('2d');
      if (!g) return;
      const a = app.view.toTarget({ x: 0, y: 0 });
      const b = app.view.toTarget({ x: STAGE_W, y: STAGE_H });
      try {
        g.drawImage(src, a.x, a.y, b.x - a.x, b.y - a.y, 0, 0, c.width, c.height);
      } catch {
        return;
      }
      snap = c;
      t0 = app.now;
    },
    progress,
  };
  const layer: Layer = {
    name: 'crossfade',
    order: 117,
    enabled: () => progress() !== null,
    draw(g) {
      const p = progress();
      if (p === null || !snap) return;
      g.save();
      g.globalAlpha = 1 - p;
      g.drawImage(snap, 0, 0, STAGE_W, STAGE_H);
      g.restore();
    },
  };
  app.addLayer(layer);
  app.transition = tr;
  return tr;
}
