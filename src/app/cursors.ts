import { store } from '../core/store';
import { drawCursor, type CursorDraw, type CursorStyle } from '../render/cursor';
import type { Layer } from '../render/renderer';
import type { App } from './App';

const TOOL_ICONS: Record<string, string> = {
  draw: '✏️',
  chalk: '🖍️',
  eraser: '🧽',
  measure: '📏',
  attach: '🔗',
  laser: '🔴',
  arrow: '➡️',
  solid: '✏️',
};

export interface CursorOptions {
  style: CursorStyle;
  /** Show cursors in the recording / output. */
  inRecording: boolean;
}

/** Cursor model for this frame (shared by the overlay and the recorded cursors layer). */
export function cursorDraws(app: App): CursorDraw[] {
  const input = app.input;
  if (!input) return [];
  const tool = store.tool.value;
  const extraProgress = app.cursorProgress;
  return input.frames.map((f) => {
    const h = input.recognizer.hands.get(f.id);
    const extra = extraProgress(f.id);
    return {
      at: f.cursor,
      pinching: !!h?.pinching,
      progress: Math.max(input.recognizer.holdProgress(f.id, app.now), extra?.progress ?? 0),
      icon: extra?.icon ?? TOOL_ICONS[tool],
      tips: f.tips,
      landmarks: app.cursorOpts.style === 'glow' ? f.landmarks : undefined,
      isMouse: f.source === 'mouse',
      locked: store.gestureLocked.value,
    };
  });
}

/** Overlay canvas above the HTML UI (never recorded). */
export function setupOverlay(app: App): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'overlay';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const g = canvas.getContext('2d')!;
  let dpr = 1;
  const fit = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  };
  window.addEventListener('resize', fit);
  fit();
  let drewLast = false;
  app.hooks.overlay.push(() => {
    const draws = cursorDraws(app);
    if (!draws.length && !drewLast) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    drewLast = draws.length > 0;
    if (!app.input) return;
    const theme = app.renderCtx().theme;
    for (const d of draws) {
      const map = (p: { x: number; y: number }) => {
        const c = app.input!.stageToClient(p);
        return { x: c.x * dpr, y: c.y * dpr };
      };
      drawCursor(
        g,
        { ...d, at: map(d.at), tips: d.tips?.map(map), landmarks: d.landmarks?.map(map) },
        app.cursorOpts.style,
        theme.accent,
        dpr,
      );
    }
  });
  return canvas;
}

/** Recorded cursors layer: only drawn into the output (the preview uses the overlay). */
export function cursorsLayer(app: App): Layer {
  return {
    name: 'cursors',
    order: 130,
    enabled: (f) => !!f.ext.output && app.cursorOpts.inRecording,
    draw(g, f) {
      for (const d of cursorDraws(app))
        drawCursor(g, { ...d, isMouse: false }, app.cursorOpts.style, f.rc.theme.accent, 1);
    },
  };
}
