import { effect, signal } from '@preact/signals';
import { GROUND_Y, PX_PER_M, STAGE_H, STAGE_W } from '../core/units';
import type { Vec } from '../core/types';
import type { Interceptor } from '../input/interaction';
import { arrow } from '../render/draw';
import type { Layer } from '../render/renderer';
import { snapPoint } from '../teaching/measure';
import type { App } from './App';

/** Grid + axes (spec 04 §9): 1 m grid, 0.5 m minor, axes through a draggable origin. */
export const gridOn = signal(false);
export const DEFAULT_ORIGIN: Vec = { x: 100, y: GROUND_Y };
export const origin = signal<Vec>({ ...DEFAULT_ORIGIN });
const HANDLE_R = 16;

/** The origin snaps to an object's centre / edge nearby, else to 0.1 m steps. */
function snapOrigin(app: App, p: Vec): Vec {
  const s = snapPoint(p, app.lab.things);
  if (s.kind !== 'none') return s.p;
  const q = (v: number) => Math.round(v / 10) * 10;
  return { x: Math.max(0, Math.min(STAGE_W, q(p.x))), y: Math.max(0, Math.min(STAGE_H, q(p.y))) };
}

export function setupGrid(app: App): void {
  // Readouts and graphs read positions relative to the origin while the axes are on.
  effect(() => {
    app.axesOrigin = gridOn.value ? { ...origin.value } : null;
  });

  app.commands.register({
    name: 'grid',
    label: 'Grid and axes',
    run: (args) => {
      const on = typeof args?.on === 'boolean' ? args.on : !gridOn.value;
      if (on !== gridOn.value) app.beforeMutate?.(on ? 'grid on' : 'grid off');
      gridOn.value = on;
    },
  });
  app.commands.register({
    name: 'axesOrigin',
    label: 'Move the axes origin',
    run: (args) => {
      const x = Number(args?.x);
      const y = Number(args?.y);
      app.beforeMutate?.('move origin');
      origin.value = Number.isFinite(x) && Number.isFinite(y) ? { x, y } : { ...DEFAULT_ORIGIN };
    },
  });
  app.bus.on('scene:load', () => {
    gridOn.value = app.scene?.tools.grid ?? false;
    const o = app.scene?.tools.origin;
    origin.value = o ? { x: o.x, y: o.y } : { ...DEFAULT_ORIGIN };
  });

  // Drag the origin handle (press captured so no tool sees it).
  let dragging: string | null = null;
  const interceptor: Interceptor = {
    name: 'axesOrigin',
    press(e) {
      if (!gridOn.value) return false;
      if (Math.hypot(e.at.x - origin.value.x, e.at.y - origin.value.y) > HANDLE_R) return false;
      app.beforeMutate?.('move origin');
      dragging = e.hand;
      return true;
    },
    move(e) {
      if (dragging === e.hand) origin.value = snapOrigin(app, e.at);
    },
    release(e) {
      if (dragging === e.hand) origin.value = snapOrigin(app, e.at);
      dragging = null;
    },
  };
  app.input?.interaction.interceptors.push(interceptor);

  const layer: Layer = {
    name: 'grid',
    order: 15,
    enabled: () => gridOn.value,
    draw(g, f) {
      const o = origin.value;
      const th = f.rc.theme;
      const w = f.rc.pxScale;
      g.save();
      // Lines on the origin's lattice: minor every 0.5 m, major every 1 m.
      const lattice: [number, number, number][] = [
        [PX_PER_M / 2, 0.07, 1],
        [PX_PER_M, 0.16, 1.2],
      ];
      for (const [step, alpha, lw] of lattice) {
        g.strokeStyle = th.text;
        g.globalAlpha = alpha;
        g.lineWidth = lw * w;
        g.beginPath();
        for (let x = ((o.x % step) + step) % step; x <= STAGE_W; x += step) {
          g.moveTo(x, 0);
          g.lineTo(x, STAGE_H);
        }
        for (let y = ((o.y % step) + step) % step; y <= STAGE_H; y += step) {
          g.moveTo(0, y);
          g.lineTo(STAGE_W, y);
        }
        g.stroke();
      }
      g.globalAlpha = 0.9;
      arrow(g, 0, o.y, STAGE_W - 6, o.y, th.text, 2);
      arrow(g, o.x, STAGE_H, o.x, 6, th.text, 2);
      g.font = `600 ${f.rc.bigText ? 15 : 11.5}px ui-monospace, Menlo, Consolas, monospace`;
      g.fillStyle = th.text;
      g.textAlign = 'center';
      g.textBaseline = 'top';
      for (let k = Math.ceil(-o.x / PX_PER_M); o.x + k * PX_PER_M < STAGE_W - 30; k++)
        if (k !== 0) g.fillText(String(k), o.x + k * PX_PER_M, o.y + 5);
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      for (let k = Math.ceil((o.y - STAGE_H) / PX_PER_M); o.y - k * PX_PER_M > 24; k++)
        if (k !== 0) g.fillText(String(k), o.x - 6, o.y - k * PX_PER_M);
      g.textAlign = 'left';
      g.fillText('x (m)', STAGE_W - 60, o.y - 14);
      g.fillText('y (m)', o.x + 10, 18);
      // Origin handle.
      g.globalAlpha = 1;
      g.fillStyle = th.accent;
      g.beginPath();
      g.arc(o.x, o.y, 7, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = th.accent;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(o.x, o.y, HANDLE_R - 3, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    },
  };
  app.addLayer(layer);
}
