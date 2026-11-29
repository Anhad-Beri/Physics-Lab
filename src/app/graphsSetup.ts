import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { fmtNum } from '../core/format';
import { STAGE_H, STAGE_W } from '../core/units';
import type { Thing } from '../core/types';
import { uid } from '../core/ids';
import type { Layer } from '../render/renderer';
import { SIMULATED, footnote } from '../render/draw';
import {
  GRAPH_HZ,
  GRAPH_META,
  MAX_GRAPHS,
  Series,
  graphKindFromName,
  layoutGraphs,
  niceTicks,
  sampleThing,
  type GraphKind,
  type Rect,
} from '../teaching/graphs';
import type { App } from './App';

export interface GraphSpec {
  id: string;
  thingId: string;
  kind: GraphKind;
  pinned: boolean;
}

/** Open graphs (≤ 3); saved in scene.tools.graphs. */
export const graphs = signal<GraphSpec[]>([]);
/** Samples per graph id. */
export const graphData = new Map<string, Series>();

const STEPS_PER_SAMPLE = Math.round(60 / GRAPH_HZ);

export function setupGraphs(app: App): void {
  const set = (list: GraphSpec[], label: string) => {
    app.beforeMutate?.(label);
    graphs.value = list;
    for (const id of [...graphData.keys()]) if (!list.some((g) => g.id === id)) graphData.delete(id);
  };
  const target = (args?: Record<string, unknown>): Thing | undefined => {
    const id = typeof args?.thingId === 'string' ? args.thingId : null;
    if (id) return app.lab.getThing(id);
    // The selection, else the most recently added moving thing.
    return app.selected() ?? [...app.lab.things].reverse().find((t) => t.bodies.some((b) => !b.isStatic));
  };
  const add = (t: Thing, kind: GraphKind, base = graphs.value): GraphSpec[] => {
    const list = base.filter((g) => !(g.thingId === t.id && g.kind === kind));
    list.push({ id: uid('graph'), thingId: t.id, kind, pinned: false });
    // Up to 3 graphs: the oldest goes.
    return list.slice(-MAX_GRAPHS);
  };

  app.commands.register({
    name: 'graph',
    label: 'Graphs for the selection',
    keys: ['G'],
    run: (args) => {
      const t = target(args);
      if (!t) {
        app.bus.emit('toast', { text: 'Select an object to graph', kind: 'info' });
        return;
      }
      const name =
        typeof args?.kind === 'string' ? args.kind : typeof args?.graph === 'string' ? args.graph : null;
      if (name) {
        const kind = graphKindFromName(name);
        if (!kind || (kind === 'theta' && t.type !== 'pendulum')) {
          app.bus.emit('toast', { text: `No ${name} graph for ${t.name}`, kind: 'info' });
          return;
        }
        // Toggle when it is already open.
        const open = graphs.value.find((g) => g.thingId === t.id && g.kind === kind);
        set(open ? graphs.value.filter((g) => g !== open) : add(t, kind), `graph ${kind}`);
        return;
      }
      // G: toggles x–t + v–t for the selection.
      const mine = graphs.value.filter((g) => g.thingId === t.id);
      if (mine.length)
        set(
          graphs.value.filter((g) => g.thingId !== t.id),
          'graphs off',
        );
      else set(add(t, 'v', add(t, 'x')), 'graphs on');
    },
  });
  app.commands.register({
    name: 'graphClose',
    label: 'Close graph',
    run: (args) =>
      set(
        graphs.value.filter((g) => g.id !== args?.id),
        'close graph',
      ),
  });
  app.commands.register({
    name: 'graphsClear',
    label: 'Close all graphs',
    run: () => set([], 'close graphs'),
  });
  app.commands.register({
    name: 'graphPin',
    label: 'Pin / dock graphs',
    run: (args) => {
      const t = target(args);
      const list = graphs.value.map((g) =>
        (args?.id ? g.id === args.id : g.thingId === t?.id) ? { ...g, pinned: !g.pinned } : g,
      );
      set(list, 'pin graph');
    },
  });

  // Sampling at 30 Hz from the fixed-step loop (pausing freezes the graphs).
  app.hooks.postStep.push(() => {
    if (!graphs.value.length || app.lab.world.stepCount % STEPS_PER_SAMPLE) return;
    const t = app.lab.simTime;
    const ctx = { world: app.lab.world, accel: app.accel, origin: app.axesOrigin };
    let gone = false;
    for (const g of graphs.value) {
      const th = app.lab.getThing(g.thingId);
      if (!th) {
        gone = true;
        continue;
      }
      const v = sampleThing(th, g.kind, ctx);
      if (!v) continue;
      let s = graphData.get(g.id);
      if (!s) graphData.set(g.id, (s = new Series()));
      s.push(t, v);
    }
    if (gone) graphs.value = graphs.value.filter((g) => app.lab.getThing(g.thingId));
  });
  app.bus.on('scene:load', () => {
    graphData.clear();
    graphs.value = (app.scene?.tools.graphs ?? [])
      .filter((g) => (GRAPH_META as Record<string, unknown>)[g.kind])
      .map((g) => ({ ...g, kind: g.kind as GraphKind }));
  });

  const layer: Layer = {
    name: 'graphs',
    order: 100,
    enabled: () => graphs.value.length > 0,
    draw(g, f) {
      const big = f.rc.bigText;
      const size = big ? { w: 420, h: 240 } : { w: 320, h: 180 };
      const list = graphs.value;
      const anchors = list.map((s) => {
        const th = app.lab.getThing(s.thingId);
        const b = th?.bodies[0];
        return b
          ? {
              x: b.bounds.min.x,
              y: b.bounds.min.y,
              w: b.bounds.max.x - b.bounds.min.x,
              h: b.bounds.max.y - b.bounds.min.y,
            }
          : null;
      });
      const rects = layoutGraphs(
        list.map((s, i) => ({ pinned: s.pinned, anchor: anchors[i] })),
        size,
        { w: STAGE_W, h: STAGE_H },
      );
      const win = settings.value.display.graphWindow;
      // Replay: draw up to the replayed moment, from the same data.
      const rp = app.replayer;
      const tNow = rp?.active || rp?.scrubbing ? rp.t : app.lab.simTime;
      list.forEach((s, i) => {
        const th = app.lab.getThing(s.thingId);
        drawGraph(g, rects[i], s, th?.name ?? '', graphData.get(s.id), tNow, win, f.rc.theme, big);
        if (f.rc.footnotes !== false)
          footnote(g, rects[i].x + 8, rects[i].y + rects[i].h - 3, SIMULATED, f.rc.theme.textDim, big);
      });
    },
  };
  app.addLayer(layer);
}

type Theme = {
  text: string;
  textDim: string;
  panel: string;
  panelBorder: string;
  grid: string;
  things: string[];
};

function drawGraph(
  g: CanvasRenderingContext2D,
  r: Rect,
  spec: GraphSpec,
  name: string,
  data: Series | undefined,
  tNow: number,
  win: number,
  th: Theme,
  big: boolean,
): void {
  const meta = GRAPH_META[spec.kind];
  const fs = big ? 15 : 11.5;
  const padL = big ? 52 : 42;
  const padB = big ? 26 : 20;
  const padT = big ? 26 : 20;
  const plot = { x: r.x + padL, y: r.y + padT, w: r.w - padL - 10, h: r.h - padT - padB };
  g.save();
  g.fillStyle = th.panel;
  g.strokeStyle = th.panelBorder;
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(r.x, r.y, r.w, r.h, 10);
  g.fill();
  g.stroke();
  g.font = `600 ${fs}px system-ui, sans-serif`;
  g.fillStyle = th.text;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.fillText(`${meta.title} · ${name}`, r.x + 10, r.y + 5);

  const t1 = Math.max(tNow, win);
  const t0 = t1 - win;
  const [i0, i1] = data ? data.range(t0, tNow + 1e-9) : [0, -1];
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = i0; i <= i1; i++)
    for (const v of data!.v[i]) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  if (lo === Infinity) {
    lo = 0;
    hi = 1;
  }
  if (spec.kind !== 'x' && spec.kind !== 'theta') lo = Math.min(0, lo);
  const ax = niceTicks(lo, hi, 4);
  const X = (t: number) => plot.x + ((t - t0) / win) * plot.w;
  const Y = (v: number) => plot.y + plot.h - ((v - ax.min) / (ax.max - ax.min)) * plot.h;

  // Grid + y ticks.
  g.strokeStyle = th.grid;
  g.fillStyle = th.textDim;
  g.font = `${fs - 1}px ui-monospace, Menlo, Consolas, monospace`;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (const v of ax.ticks) {
    const y = Y(v);
    g.beginPath();
    g.moveTo(plot.x, y);
    g.lineTo(plot.x + plot.w, y);
    g.stroke();
    g.fillText(fmtNum(v, 3), plot.x - 4, y);
  }
  // x ticks every 2 s (5 s for long windows).
  const xs = win > 15 ? 5 : 2;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (let t = Math.ceil(t0 / xs) * xs; t <= t1 + 1e-9; t += xs) {
    const x = X(t);
    g.beginPath();
    g.moveTo(x, plot.y);
    g.lineTo(x, plot.y + plot.h);
    g.stroke();
    g.fillText(`${Math.round(t)}`, x, plot.y + plot.h + 3);
  }
  g.textAlign = 'right';
  g.fillText(`t (s)`, plot.x + plot.w, r.y + r.h - fs - 2);
  g.save();
  g.translate(r.x + 10, plot.y + plot.h / 2);
  g.rotate(-Math.PI / 2);
  g.textAlign = 'center';
  g.fillText(meta.unit, 0, -6);
  g.restore();

  // Series.
  g.save();
  g.beginPath();
  g.rect(plot.x, plot.y, plot.w, plot.h);
  g.clip();
  meta.series.forEach((_name, k) => {
    if (!data || i1 < i0) return;
    const c = th.things[k % th.things.length];
    g.strokeStyle = c;
    g.lineWidth = big ? 3 : 2.2;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = i0; i <= i1; i++) {
      const x = X(data.t[i]);
      const y = Y(data.v[i][k]);
      if (i === i0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    // Current-value dot.
    const xl = X(data.t[i1]);
    const yl = Y(data.v[i1][k]);
    g.fillStyle = c;
    g.beginPath();
    g.arc(xl, yl, big ? 4.5 : 3.5, 0, Math.PI * 2);
    g.fill();
  });
  g.restore();
  // Current-value labels (top right), one per series.
  if (data && i1 >= i0) {
    g.font = `600 ${fs}px ui-monospace, Menlo, Consolas, monospace`;
    g.textAlign = 'right';
    g.textBaseline = 'top';
    let x = r.x + r.w - 10;
    for (let k = meta.series.length - 1; k >= 0; k--) {
      const txt = `${meta.series[k]} ${fmtNum(data.v[i1][k], 3)}`;
      g.fillStyle = th.things[k % th.things.length];
      g.fillText(txt, x, plot.y + 2);
      x -= g.measureText(txt).width + 10;
    }
  }
  g.restore();
}
