import { signal } from '@preact/signals';
import { clamp } from '../core/math';
import { fmtNum } from '../core/format';
import { arrow, lineScale } from '../render/draw';
import type { Layer } from '../render/renderer';
import { A_PX_PER_MS2, AccelTracker, V_PX_PER_MS } from '../teaching/kinematics';
import type { App } from './App';

/** Acceleration arrows (magenta) and velocity components (dashed vx / vy), spec 04 §4. */
export const accelOn = signal(false);
export const componentsOn = signal(false);

const MS = 60 / 100;

function dashed(
  g: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  c: string,
  w: number,
) {
  g.save();
  g.setLineDash([6, 5]);
  arrow(g, x1, y1, x2, y2, c, w);
  g.restore();
}

function toggle(app: App, name: 'accel' | 'components', s: typeof accelOn, label: string): void {
  app.commands.register({
    name,
    label,
    run: (args) => {
      const on = typeof args?.on === 'boolean' ? args.on : !s.value;
      if (on !== s.value) app.beforeMutate?.(`${name} ${on ? 'on' : 'off'}`);
      s.value = on;
    },
  });
}

export function setupVectors(app: App): AccelTracker {
  const tracker = new AccelTracker();
  app.accel = tracker;
  toggle(app, 'accel', accelOn, 'Acceleration arrows');
  toggle(app, 'components', componentsOn, 'Velocity components');

  app.hooks.postStep.push(() => {
    const live = new Set<string>();
    for (const t of app.lab.things)
      t.bodies.forEach((b, i) => {
        if (b.isStatic) return;
        const k = `${t.id}#${i}`;
        live.add(k);
        tracker.push(k, b.velocity.x, b.velocity.y);
      });
    tracker.prune(live);
  });
  app.bus.on('scene:load', () => {
    tracker.clear();
    accelOn.value = app.scene?.tools.accel ?? false;
    componentsOn.value = app.scene?.tools.components ?? false;
  });

  const layer: Layer = {
    name: 'vectors2',
    order: 71,
    enabled: (f) => accelOn.value || (componentsOn.value && f.vectors),
    draw(g, f) {
      const w = 3 * lineScale(f.rc);
      g.font = `600 ${f.rc.bigText ? 17 : 12.5}px ui-monospace, Menlo, Consolas, monospace`;
      g.textBaseline = 'bottom';
      g.textAlign = 'left';
      for (const t of f.lab.things) {
        if (t.hidden) continue;
        const sel = f.selected === t.id;
        const i = t.bodies.findIndex((b) => !b.isStatic);
        if (i < 0) continue;
        const b = t.bodies[i];
        const { x, y } = b.position;
        if (componentsOn.value && f.vectors) {
          const vx = b.velocity.x * MS;
          const vy = b.velocity.y * MS;
          const c = f.rc.theme.velocity;
          for (const [d, comp, name] of [
            [0, vx, 'vx'],
            [1, vy, 'vy'],
          ] as const) {
            if (Math.abs(comp) < 0.25) continue;
            const len = clamp(Math.abs(comp) * V_PX_PER_MS, 14, 190) * Math.sign(comp);
            const ex = d === 0 ? x + len : x;
            const ey = d === 1 ? y + len : y;
            dashed(g, x, y, ex, ey, c, w * 0.7);
            if (sel) {
              g.fillStyle = c;
              // Screen y is down; physics vy is up-positive.
              g.fillText(`${name} = ${fmtNum(d === 0 ? comp : -comp, 2)} m/s`, ex + 6, ey - 4);
            }
          }
        }
        if (accelOn.value) {
          const a = tracker.accel(`${t.id}#${i}`);
          if (!a) continue;
          const m = Math.hypot(a.ax, a.ay);
          if (m < 0.3) continue;
          const len = clamp(m * A_PX_PER_MS2, 14, 190);
          const ex = x + (a.ax / m) * len;
          const ey = y + (a.ay / m) * len;
          arrow(g, x, y, ex, ey, f.rc.theme.accel, w);
          if (sel) {
            g.fillStyle = f.rc.theme.accel;
            g.fillText(`a = ${fmtNum(m, 2)} m/s²`, ex + 6, ey + 16);
          }
        }
      }
    },
  };
  app.addLayer(layer);
  return tracker;
}
