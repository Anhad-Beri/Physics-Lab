import { signal } from '@preact/signals';
import { store } from '../core/store';
import type { Vec } from '../core/types';
import { drawProtractor } from '../equipment/measureThings';
import type { Tool } from '../input/interaction';
import type { Layer } from '../render/renderer';
import { distM, fmtDist, snapPoint, type Snap } from '../teaching/measure';
import type { App } from './App';

export type MeasureMode = 'ruler' | 'protractor' | 'gate';
export const MEASURE_MODES: { id: MeasureMode; label: string; icon: string; hint: string }[] = [
  { id: 'ruler', label: 'Ruler', icon: '📏', hint: 'drag from A to B' },
  { id: 'protractor', label: 'Protractor', icon: '📐', hint: 'press at the vertex, drag ray 1, tap ray 2' },
  { id: 'gate', label: 'Speed gate', icon: '🚦', hint: 'draw a short line across the path' },
];
export const measureMode = signal<MeasureMode>('ruler');

/** A drag shorter than this is a tap (select), not a measurement. */
const MIN_PX = 10;

interface Pending {
  hand: string;
  mode: MeasureMode;
  /** Ruler a / protractor vertex. */
  a: Snap;
  /** Ruler b / protractor ray 1 end. */
  b: Snap;
  /** Protractor: waiting for the ray-2 tap. */
  phase: 'drag' | 'ray2';
  c?: Snap;
}

export function setupMeasure(app: App): void {
  const input = app.input!;
  let pending: Pending | null = null;
  const snap = (p: Vec): Snap => snapPoint(p, app.lab.things);

  const finish = (kind: MeasureMode, params: Record<string, unknown>, at: Vec) => {
    app.beforeMutate?.(kind);
    const t = app.lab.add(kind, at, params);
    store.thingVersion.value++;
    app.select(t.id);
    pending = null;
  };

  const tool: Tool = {
    name: 'measure',
    press(e) {
      if (pending?.phase === 'ray2') {
        pending.hand = e.hand;
        pending.c = snap(e.at);
        return true;
      }
      const s = snap(e.at);
      pending = { hand: e.hand, mode: measureMode.value, a: s, b: s, phase: 'drag' };
      return true;
    },
    move(e) {
      if (!pending || pending.hand !== e.hand) return;
      if (pending.phase === 'drag') pending.b = snap(e.at);
      else if (pending.c) pending.c = snap(e.at);
    },
    release(e) {
      const p = pending;
      if (!p || p.hand !== e.hand) return;
      const a = p.a.p;
      const b = p.b.p;
      if (p.phase === 'ray2' && p.c) {
        finish('protractor', { v: a, p1: b, p2: p.c.p }, a);
        return;
      }
      if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_PX) {
        // A tap: select what is there.
        pending = null;
        app.select(app.lab.thingAt(e.at)?.thing.id ?? null);
        return;
      }
      if (p.mode !== 'protractor') finish(p.mode, { a, b }, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      else p.phase = 'ray2';
    },
    cancel: () => {
      if (pending?.phase === 'drag') pending = null;
    },
    deactivate: () => {
      pending = null;
    },
  };
  input.interaction.addTool(tool);

  app.commands.register({
    name: 'measureMode',
    label: 'Measure tool',
    run: (args) => {
      const m = String(args?.mode ?? '') as MeasureMode;
      if (!MEASURE_MODES.some((x) => x.id === m)) return;
      measureMode.value = m;
      pending = null;
      if (store.tool.value !== 'measure') app.commands.run('tool', { tool: 'measure' });
    },
  });
  app.escapeHandlers.unshift(() => {
    if (!pending) return false;
    pending = null;
    return true;
  });

  const ring = (g: CanvasRenderingContext2D, s: Snap) => {
    if (s.kind === 'none') return;
    g.beginPath();
    g.arc(s.p.x, s.p.y, s.kind === 'centre' ? 9 : 7, 0, Math.PI * 2);
    g.stroke();
  };
  app.addLayer({
    name: 'measurePreview',
    order: 90,
    enabled: () => store.tool.value === 'measure',
    draw(g, f) {
      const c = f.rc.theme.accent2;
      g.save();
      g.strokeStyle = c;
      g.lineWidth = 2;
      // Snap hints under each cursor.
      for (const fr of input.frames) ring(g, snap(fr.cursor));
      const p = pending;
      if (p) {
        if (p.mode !== 'protractor') {
          g.setLineDash([7, 5]);
          g.beginPath();
          g.moveTo(p.a.p.x, p.a.p.y);
          g.lineTo(p.b.p.x, p.b.p.y);
          g.stroke();
          g.setLineDash([]);
          g.font = `700 ${f.rc.bigText ? 17 : 12.5}px ui-monospace, Menlo, Consolas, monospace`;
          g.fillStyle = c;
          g.textAlign = 'left';
          g.fillText(fmtDist(distM(p.a.p, p.b.p)), p.b.p.x + 10, p.b.p.y - 10);
        } else {
          const cursor = input.frames[0]?.cursor;
          const c2 = p.phase === 'ray2' ? (p.c?.p ?? (cursor ? snap(cursor).p : null)) : null;
          drawProtractor(g, p.a.p, p.b.p, c2, f.rc);
        }
        ring(g, p.a);
      }
      g.restore();
    },
  } satisfies Layer);
}
