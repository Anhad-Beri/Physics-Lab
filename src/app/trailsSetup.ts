import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { GHOST_ALPHA, drawTrail, strobeGhosts, thingColour, trailOf, trailThings } from '../teaching/trails';
import type { Thing } from '../core/types';
import type { Layer } from '../render/renderer';
import type { App } from './App';

/** "All trails" toggle (T); saved in scene.tools.trails. */
export const allTrails = signal(false);

/**
 * Motion trails (spec 04 §3): the last N s (setting) of every flagged thing, or all moving things,
 * drawn from the replay buffer on the recorded stage.
 */
export function setupTrails(app: App): void {
  app.commands.register({
    name: 'trails',
    label: 'Motion trails (all)',
    keys: ['T'],
    run: (args) => {
      const on = typeof args?.on === 'boolean' ? args.on : !allTrails.value;
      if (on !== allTrails.value) app.beforeMutate?.(on ? 'trails on' : 'trails off');
      allTrails.value = on;
    },
  });
  app.commands.register({
    name: 'trail',
    label: 'Trail for this object',
    run: () => {
      const t = app.selected();
      if (!t) return;
      app.beforeMutate?.('trail');
      t.data.trail = t.data.trail !== true;
    },
  });
  // Strobe: per object; ghosts count from when it was switched on.
  const strobeStart = new Map<string, number>();
  app.commands.register({
    name: 'strobe',
    label: 'Strobe (multi-exposure) for this object',
    run: () => {
      const t = app.selected();
      if (!t) return;
      app.beforeMutate?.('strobe');
      t.data.strobe = t.data.strobe !== true;
      if (t.data.strobe) strobeStart.set(t.id, app.lab.simTime);
    },
  });
  app.bus.on('scene:load', () => {
    strobeStart.clear();
    allTrails.value = app.scene?.tools.trails ?? false;
  });

  const layer: Layer = {
    name: 'trails',
    order: 60,
    enabled: () => !!app.replay && !app.replayer?.active,
    draw(g, f) {
      const buf = app.replay!;
      const secs = settings.value.display.trailSeconds;
      for (const t of trailThings(app.lab.things, allTrails.value)) {
        const colour = thingColour(t, f.rc.theme.accent);
        t.bodies.forEach((b, i) => {
          if (b.isStatic) return;
          drawTrail(g, trailOf(buf, `${t.id}#${i}`, secs), colour);
        });
      }
    },
  };
  app.addLayer(layer);
  app.addLayer({
    name: 'strobe',
    order: 62,
    enabled: () => !!app.replay && !app.replayer?.active,
    draw(g, f) {
      const buf = app.replay!;
      const interval = settings.value.display.strobeInterval;
      for (const t of app.lab.things) {
        if (t.data.strobe !== true) continue;
        const start = strobeStart.get(t.id) ?? buf.firstTime;
        const colour = thingColour(t, f.rc.theme.accent);
        t.bodies.forEach((b, i) => {
          if (b.isStatic && !t.frozen) return;
          drawGhosts(g, b, strobeGhosts(buf, `${t.id}#${i}`, interval, start), colour, f.rc.bigText);
        });
      }
    },
  });
}

/** Ghost copies of a body's outline at past poses, with time labels on every 5th. */
function drawGhosts(
  g: CanvasRenderingContext2D,
  b: Thing['bodies'][number],
  ghosts: ReturnType<typeof strobeGhosts>,
  colour: string,
  bigText: boolean,
): void {
  if (!ghosts.length) return;
  const parts = b.parts.length > 1 ? b.parts.slice(1) : b.parts;
  // Outline relative to the body at angle 0.
  const c0 = Math.cos(-b.angle);
  const s0 = Math.sin(-b.angle);
  const rel = parts.map((p) =>
    p.vertices.map((v) => {
      const dx = v.x - b.position.x;
      const dy = v.y - b.position.y;
      return { x: dx * c0 - dy * s0, y: dx * s0 + dy * c0 };
    }),
  );
  g.save();
  g.fillStyle = colour;
  g.strokeStyle = colour;
  for (const gh of ghosts) {
    const c = Math.cos(gh.angle);
    const s = Math.sin(gh.angle);
    g.globalAlpha = GHOST_ALPHA;
    g.beginPath();
    for (const poly of rel) {
      poly.forEach((v, j) => {
        const x = gh.x + v.x * c - v.y * s;
        const y = gh.y + v.x * s + v.y * c;
        if (j) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.closePath();
    }
    g.fill();
    if (gh.label) {
      g.globalAlpha = 0.9;
      g.font = `600 ${bigText ? 16 : 12}px system-ui, sans-serif`;
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.fillText(gh.label, gh.x + 6 + (b.bounds.max.x - b.bounds.min.x) / 2, gh.y);
      g.fillStyle = colour;
    }
  }
  g.restore();
}
