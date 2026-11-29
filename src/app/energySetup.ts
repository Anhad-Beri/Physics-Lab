import { signal } from '@preact/signals';
import { fmtNum } from '../core/format';
import { STAGE_H, STAGE_W, engineToG } from '../core/units';
import type { Theme } from '../core/types';
import type { Layer } from '../render/renderer';
import { SIMULATED, footnote } from '../render/draw';
import { EnergyLedger, mechanical, type EnergyBudget } from '../teaching/energyBars';
import { layoutGraphs, niceTicks, type Rect } from '../teaching/graphs';
import { graphs } from './graphsSetup';
import type { App } from './App';

/** Energy bars widget: for one thing, or the whole scene (thingId null). */
export const energyBars = signal<{ thingId: string | null; pinned: boolean } | null>(null);
/** Latest budget (tests, a11y readout). */
export const energyNow = signal<EnergyBudget | null>(null);

export function setupEnergy(app: App): void {
  const ledger = new EnergyLedger();
  const set = (v: typeof energyBars.value, label: string) => {
    app.beforeMutate?.(label);
    energyBars.value = v;
    ledger.reset();
  };
  const run = (args?: Record<string, unknown>) => {
    const on = typeof args?.on === 'boolean' ? args.on : null;
    const scene = args?.scene === true;
    const target = scene
      ? null
      : ((typeof args?.thingId === 'string' ? args.thingId : app.selected()?.id) ?? null);
    const cur = energyBars.value;
    if (on === false || (on === null && cur && cur.thingId === target)) return set(null, 'energy bars off');
    set({ thingId: target, pinned: cur?.pinned ?? false }, 'energy bars on');
  };
  app.commands.register({ name: 'energy', label: 'Energy bars', run });
  app.commands.register({ name: 'energyBars', label: 'Energy bars', run });
  app.commands.register({
    name: 'energyPin',
    label: 'Pin / dock energy bars',
    run: () =>
      energyBars.value && set({ ...energyBars.value, pinned: !energyBars.value.pinned }, 'pin energy'),
  });
  // Any edit re-captures E_initial (thermal restarts from 0).
  for (const ev of ['thing:add', 'thing:remove', 'thing:change', 'world:change', 'scene:load'] as const)
    app.bus.on(ev, () => ledger.reset());
  app.bus.on('scene:load', () => {
    energyBars.value = app.scene?.tools.energy ?? null;
  });

  app.hooks.postStep.push(() => {
    const e = energyBars.value;
    if (!e) return;
    const target = e.thingId ? app.lab.getThing(e.thingId) : null;
    if (e.thingId && !target) {
      energyBars.value = null;
      energyNow.value = null;
      return;
    }
    const g = engineToG(app.lab.world.engine.gravity.y);
    const list = target ? [target] : app.lab.things;
    // Setting up: held by a hand, frozen or hovering → E_initial follows.
    const settingUp = list.some((t) => t.frozen || t.hover || app.input?.grab.holding(t));
    energyNow.value = ledger.update(mechanical(app.lab.things, target ?? null, g), settingUp);
  });

  const layer: Layer = {
    name: 'energyBars',
    order: 101,
    enabled: () => !!energyBars.value && !!energyNow.value,
    draw(g, f) {
      const e = energyBars.value!;
      const big = f.rc.bigText;
      const size = big ? { w: 420, h: 240 } : { w: 320, h: 180 };
      const target = e.thingId ? app.lab.getThing(e.thingId) : null;
      const b = target?.bodies[0];
      let r: Rect;
      if (e.pinned && b) {
        const anchor = {
          x: b.bounds.min.x,
          y: b.bounds.min.y,
          w: b.bounds.max.x - b.bounds.min.x,
          h: b.bounds.max.y - b.bounds.min.y,
        };
        r = layoutGraphs([{ pinned: true, anchor }], size, { w: STAGE_W, h: STAGE_H })[0];
      } else {
        // Docked below the docked graphs (left side when the right column is full).
        const n = graphs.value.filter((q) => !q.pinned).length;
        const y = 16 + n * (size.h + 12);
        r = y + size.h <= STAGE_H - 50 ? { x: STAGE_W - size.w - 16, y, ...size } : { x: 16, y: 16, ...size };
      }
      drawBars(g, r, energyNow.value!, target?.name ?? 'Whole scene', f.rc.theme, big);
      if (f.rc.footnotes !== false)
        footnote(g, r.x + r.w - 8, r.y + r.h - 3, SIMULATED, f.rc.theme.textDim, big, 'right');
    },
  };
  app.addLayer(layer);
}

const BARS: { key: keyof EnergyBudget; label: string }[] = [
  { key: 'KE', label: 'KE' },
  { key: 'PEg', label: 'PE grav' },
  { key: 'PEs', label: 'PE spring' },
  { key: 'thermal', label: 'Thermal' },
];

function drawBars(
  g: CanvasRenderingContext2D,
  r: Rect,
  e: EnergyBudget,
  name: string,
  th: Theme,
  big: boolean,
): void {
  const fs = big ? 15 : 11.5;
  const padL = big ? 50 : 40;
  const plot = {
    x: r.x + padL,
    y: r.y + (big ? 30 : 24),
    w: r.w - padL - 12,
    h: r.h - (big ? 30 : 24) - (big ? 40 : 32),
  };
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
  g.fillText(`Energy · ${name}`, r.x + 10, r.y + 5);
  g.textAlign = 'right';
  g.fillText(`total ${fmtNum(e.total, 3)} J`, r.x + r.w - 10, r.y + 5);

  const ax = niceTicks(0, Math.max(e.total, 1e-3), 4);
  const Y = (v: number) => plot.y + plot.h - (v / ax.max) * plot.h;
  g.font = `${fs - 1}px ui-monospace, Menlo, Consolas, monospace`;
  g.textBaseline = 'middle';
  g.strokeStyle = th.grid;
  g.fillStyle = th.textDim;
  for (const v of ax.ticks) {
    g.beginPath();
    g.moveTo(plot.x, Y(v));
    g.lineTo(plot.x + plot.w, Y(v));
    g.stroke();
    g.fillText(fmtNum(v, 3), plot.x - 4, Y(v));
  }
  const slot = plot.w / BARS.length;
  BARS.forEach((bar, i) => {
    const v = e[bar.key];
    const x = plot.x + i * slot + slot * 0.18;
    const w = slot * 0.64;
    g.fillStyle = th.things[i % th.things.length];
    g.fillRect(x, Y(v), w, plot.y + plot.h - Y(v));
    g.fillStyle = th.text;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText(fmtNum(v, 3), x + w / 2, Math.max(plot.y + fs, Y(v) - 2));
    g.textBaseline = 'top';
    g.fillStyle = th.textDim;
    g.fillText(bar.label, x + w / 2, plot.y + plot.h + 4);
  });
  // Total line on top.
  g.strokeStyle = th.text;
  g.lineWidth = 2;
  g.setLineDash([6, 4]);
  g.beginPath();
  g.moveTo(plot.x, Y(e.total));
  g.lineTo(plot.x + plot.w, Y(e.total));
  g.stroke();
  g.restore();
}
