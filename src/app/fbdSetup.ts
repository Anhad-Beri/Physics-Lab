import { signal } from '@preact/signals';
import { fmtNum } from '../core/format';
import { SCALED, SIMULATED, arrow, footnote } from '../render/draw';
import type { Layer } from '../render/renderer';
import { FBD_PX_PER_N, fbdScale, forcesOn, mag, netForce, type Force } from '../teaching/fbd';
import type { Theme } from '../core/types';
import type { App } from './App';

/** Free-body diagrams (F): the selected thing, or every moving thing when none is selected. */
export const fbdOn = signal(false);
/** Dashed net-force arrow (m·a). */
export const netForceOn = signal(false);
/** Most diagrams drawn at once when nothing is selected. */
const MAX_FBDS = 12;

export function setupFbd(app: App): void {
  const toggle = (s: typeof fbdOn, label: string) => (args?: Record<string, unknown>) => {
    const on = typeof args?.on === 'boolean' ? args.on : !s.value;
    if (on !== s.value) app.beforeMutate?.(`${label} ${on ? 'on' : 'off'}`);
    s.value = on;
  };
  app.commands.register({
    name: 'fbd',
    label: 'Free-body diagram',
    keys: ['F'],
    run: toggle(fbdOn, 'forces'),
  });
  // Voice "show forces" parses to the 'forces' toggle.
  app.commands.register({ name: 'forces', label: 'Free-body diagram', run: toggle(fbdOn, 'forces') });
  app.commands.register({ name: 'netForce', label: 'Net force arrow', run: toggle(netForceOn, 'net force') });
  app.bus.on('scene:load', () => {
    fbdOn.value = app.scene?.tools.fbd ?? false;
    netForceOn.value = app.scene?.tools.netForce ?? false;
  });

  const layer: Layer = {
    name: 'fbd',
    order: 72,
    enabled: () => fbdOn.value && !app.replayer?.active && !app.replayer?.scrubbing,
    draw(g, f) {
      const ctx = { world: app.lab.world, things: app.lab.things, accel: app.accel };
      const sel = f.selected ? app.lab.getThing(f.selected) : undefined;
      const targets = sel
        ? [sel]
        : app.lab.things.filter((t) => t.bodies.some((b) => !b.isStatic)).slice(0, MAX_FBDS);
      const big = f.rc.bigText;
      for (const t of targets) {
        const forces = forcesOn(t, ctx);
        if (!forces.length) continue;
        const net = netForceOn.value ? netForce(t, app.accel) : null;
        const all = net ? [...forces, net] : forces;
        const k = fbdScale(all);
        const b = t.bodies.find((q) => !q.isStatic)!;
        const { x, y } = b.position;
        const labelled = !!sel || targets.length === 1;
        for (const q of all) drawForce(g, x, y, q, k, colourOf(q, f.rc.theme), big, labelled);
        if (f.rc.footnotes !== false && labelled)
          footnote(
            g,
            x,
            y + 40,
            k < FBD_PX_PER_N ? `${SIMULATED} · ${SCALED}` : SIMULATED,
            f.rc.theme.textDim,
            big,
            'center',
          );
        // Centre-of-mass dot.
        g.fillStyle = f.rc.theme.text;
        g.beginPath();
        g.arc(x, y, 3.5, 0, Math.PI * 2);
        g.fill();
      }
    },
  };
  app.addLayer(layer);
}

function colourOf(q: Force, th: Theme): string {
  if (q.kind === 'gravity') return th.force;
  if (q.kind === 'net') return th.text;
  if (q.kind === 'friction' || q.kind === 'air') return th.accel;
  // Contact forces (normal, tension, spring, buoyancy…).
  return th.ok;
}

function drawForce(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  q: Force,
  k: number,
  c: string,
  big: boolean,
  labelled: boolean,
): void {
  const m = mag(q.F);
  if (m < 0.01) return;
  const len = Math.max(10, m * k);
  const ex = x + (q.F.x / m) * len;
  const ey = y + (q.F.y / m) * len;
  g.save();
  if (q.kind === 'net') g.setLineDash([7, 5]);
  arrow(g, x, y, ex, ey, c, big ? 4 : 3);
  g.restore();
  if (!labelled) return;
  g.font = `600 ${big ? 17 : 12.5}px ui-monospace, Menlo, Consolas, monospace`;
  g.fillStyle = c;
  g.textAlign = q.F.x >= 0 ? 'left' : 'right';
  g.textBaseline = q.F.y >= 0 ? 'top' : 'bottom';
  g.fillText(`${q.sym} = ${fmtNum(m, 3)} N`, ex + (q.F.x >= 0 ? 6 : -6), ey + (q.F.y >= 0 ? 4 : -4));
}
