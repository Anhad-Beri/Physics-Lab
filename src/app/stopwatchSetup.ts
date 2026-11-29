import { signal } from '@preact/signals';
import { GROUND_Y, STAGE_W, STEP_S } from '../core/units';
import type { Vec } from '../core/types';
import type { Interceptor } from '../input/interaction';
import type { Layer } from '../render/renderer';
import { Stopwatch, contactTime, fmtStopwatch } from '../teaching/stopwatch';
import type { App } from './App';

export interface StopwatchState {
  visible: boolean;
  running: boolean;
  /** Auto mode: start on Release, stop on the first collision of the target. */
  auto: boolean;
  /** The timed thing in auto mode (the selection at Release, else the first released thing). */
  target: string | null;
  /** Stop on hitting the ground (null) or this thing. */
  stopOn: string | null;
  laps: number[];
}

export const stopwatch = signal<StopwatchState>({
  visible: false,
  running: false,
  auto: false,
  target: null,
  stopOn: null,
  laps: [],
});
export const watch = new Stopwatch();

/** Display rectangle on the stage (for taps and drawing). */
export function stopwatchRect(big: boolean): { x: number; y: number; w: number; h: number } {
  const w = big ? 320 : 250;
  const h = big ? 84 : 66;
  return { x: STAGE_W / 2 - w / 2, y: 14, w, h };
}

const inside = (p: Vec, r: ReturnType<typeof stopwatchRect>) =>
  p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export function setupStopwatch(app: App): void {
  const now = () => app.lab.simTime;
  const sync = (patch: Partial<StopwatchState> = {}) => {
    stopwatch.value = { ...stopwatch.value, ...patch, running: watch.running, laps: [...watch.laps] };
  };

  const act = (action: string, args?: Record<string, unknown>) => {
    const s = stopwatch.value;
    switch (action) {
      case 'show':
        return sync({ visible: true });
      case 'hide':
        watch.stop(now());
        return sync({ visible: false });
      case 'start':
        watch.start(now());
        return sync({ visible: true });
      case 'stop':
        watch.stop(now());
        return sync();
      case 'toggle':
        if (!s.visible) {
          watch.start(now());
          return sync({ visible: true });
        }
        watch.toggle(now());
        return sync();
      case 'reset':
        watch.reset();
        return sync({ target: null });
      case 'lap':
        if (watch.running) watch.lap(now());
        return sync();
      case 'auto': {
        const on = typeof args?.on === 'boolean' ? args.on : !s.auto;
        return sync({ visible: true, auto: on, target: null });
      }
      case 'stopOn':
        return sync({ stopOn: typeof args?.thingId === 'string' ? args.thingId : null });
    }
  };
  app.commands.register({
    name: 'stopwatch',
    label: 'Stopwatch',
    keys: ['W'],
    run: (args) => act(typeof args?.action === 'string' ? args.action : 'toggle', args),
  });

  // Auto: start on Release (the selection, else the first released thing).
  app.bus.on('release', ({ ids }) => {
    const s = stopwatch.value;
    if (!s.auto || !ids.length) return;
    const sel = app.selected()?.id;
    watch.reset();
    watch.start(now());
    sync({ target: sel && ids.includes(sel) ? sel : ids[0] });
  });
  // …and stop on its first collision with the ground or the chosen thing.
  app.bus.on('collision:start', ({ a, b }) => {
    const s = stopwatch.value;
    if (!s.auto || !watch.running || !s.target) return;
    const other = a === s.target ? b : b === s.target ? a : undefined;
    if (other === undefined || other !== s.stopOn) return;
    const t = app.lab.getThing(s.target);
    const body = t?.bodies[0];
    // Collision events fire inside the step: positions are at its end, time is at its start.
    const stepEnd = now() + STEP_S;
    let at = stepEnd;
    if (body && other === null) {
      let bottom = -Infinity;
      const parts = body.parts.length > 1 ? body.parts.slice(1) : body.parts;
      for (const p of parts) for (const v of p.vertices) bottom = Math.max(bottom, v.y);
      at = contactTime(stepEnd, bottom - GROUND_Y, body.velocity.y);
    }
    watch.stop(at);
    sync();
    app.bus.emit('toast', { text: `⏱ ${fmtStopwatch(watch.read(at))}`, kind: 'info' });
  });
  app.bus.on('scene:load', () => {
    watch.reset();
    const saved = app.scene?.tools.stopwatch;
    sync({ visible: !!saved, auto: saved?.auto ?? false, target: null, stopOn: null });
  });

  // Tap on the display toggles start/stop (press captured so no tool sees it).
  const interceptor: Interceptor = {
    name: 'stopwatch',
    press: (e) => stopwatch.value.visible && inside(e.at, stopwatchRect(app.renderCtx().bigText)),
    release: (e) => {
      if (inside(e.at, stopwatchRect(app.renderCtx().bigText))) act('toggle');
    },
    tap: (e) => stopwatch.value.visible && inside(e.at, stopwatchRect(app.renderCtx().bigText)),
  };
  app.input?.interaction.interceptors.push(interceptor);

  const layer: Layer = {
    name: 'stopwatch',
    order: 105,
    enabled: () => stopwatch.value.visible,
    draw(g, f) {
      const big = f.rc.bigText;
      const r = stopwatchRect(big);
      const s = stopwatch.value;
      const th = f.rc.theme;
      g.save();
      g.fillStyle = th.panel;
      g.strokeStyle = s.running ? th.accent : th.panelBorder;
      g.lineWidth = s.running ? 2 : 1;
      g.beginPath();
      g.roundRect(r.x, r.y, r.w, r.h, 12);
      g.fill();
      g.stroke();
      g.fillStyle = th.text;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${big ? 44 : 34}px ui-monospace, Menlo, Consolas, monospace`;
      g.fillText(fmtStopwatch(watch.read(now())), r.x + r.w / 2, r.y + r.h * 0.42);
      g.font = `600 ${big ? 15 : 11.5}px system-ui, sans-serif`;
      g.fillStyle = th.textDim;
      const laps = s.laps
        .slice(-3)
        .map((l, i) => `L${s.laps.length - Math.min(3, s.laps.length) + i + 1} ${fmtStopwatch(l)}`);
      const info = [s.auto ? 'AUTO' : '⏱', ...laps].join('   ');
      g.fillText(info, r.x + r.w / 2, r.y + r.h - (big ? 14 : 11));
      g.restore();
    },
  };
  app.addLayer(layer);
}
