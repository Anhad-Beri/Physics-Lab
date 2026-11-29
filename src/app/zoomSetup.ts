import { store } from '../core/store';
import type { Vec } from '../core/types';
import { STAGE_H, STAGE_W } from '../core/units';
import type { App } from './App';

export const ZOOM_MAX = 3;
/** Two short, still two-hand pinches within this long reset the zoom (spec 02 §5). */
export const DOUBLE_TAP_MS = 600;
const TAP_MS = 350;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mid = (a: Vec, b: Vec): Vec => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Pinch-zoom + pan for the spotlight (fixed-point zoom: screen = p·z + f·(1 − z)). The stage point
 * that was under the hands' midpoint at the start stays under the current midpoint; zoom is
 * z₀ × scale in [1, 3]; the focus is kept inside the stage so the view never shows past its edges.
 */
export function spotlight(z0: number, f0: Vec, m0: Vec, m: Vec, scale: number): { zoom: number; focus: Vec } {
  const zoom = clamp(z0 * scale, 1, ZOOM_MAX);
  if (zoom <= 1.0001) return { zoom: 1, focus: { x: STAGE_W / 2, y: STAGE_H / 2 } };
  const t0 = { x: f0.x * (1 - z0), y: f0.y * (1 - z0) };
  const P = { x: (m0.x - t0.x) / z0, y: (m0.y - t0.y) / z0 };
  const t = { x: m.x - P.x * zoom, y: m.y - P.y * zoom };
  return {
    zoom,
    focus: { x: clamp(t.x / (1 - zoom), 0, STAGE_W), y: clamp(t.y / (1 - zoom), 0, STAGE_H) },
  };
}

/** Two-hand pinch on empty space zooms / pans the spotlight (recorded); a two-hand double tap resets. */
export function setupZoom(app: App): void {
  let start: { z0: number; f0: Vec; m0: Vec; d0: number; t: number } | null = null;
  let lastTap = -Infinity;
  const set = (zoom: number, focus?: Vec) => {
    app.view.setZoom(zoom, focus);
    store.zoom.value = app.view.zoom;
  };
  const dist = (a: Vec, b: Vec) => Math.hypot(b.x - a.x, b.y - a.y);
  app.twoHandFallback = {
    start(e) {
      start = {
        z0: app.view.zoom,
        f0: { ...app.view.focus },
        m0: mid(e.a, e.b),
        d0: Math.max(1, dist(e.a, e.b)),
        t: app.now,
      };
    },
    update(e) {
      if (!start) return;
      const s = spotlight(start.z0, start.f0, start.m0, mid(e.a, e.b), dist(e.a, e.b) / start.d0);
      set(s.zoom, s.focus);
    },
    end(e) {
      if (!start) return;
      const m = mid(e.a, e.b);
      const still =
        app.now - start.t < TAP_MS &&
        Math.abs(dist(e.a, e.b) / start.d0 - 1) < 0.15 &&
        Math.hypot(m.x - start.m0.x, m.y - start.m0.y) < 40;
      if (still) {
        // A tap never changes the view; a second one soon after resets it.
        if (app.now - lastTap < DOUBLE_TAP_MS) {
          set(1, { x: STAGE_W / 2, y: STAGE_H / 2 });
          lastTap = -Infinity;
        } else {
          set(start.z0, start.f0);
          lastTap = app.now;
        }
      }
      start = null;
    },
  };
}
