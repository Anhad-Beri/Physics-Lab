import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { drawTrail, thingColour, trailOf, trailThings } from '../teaching/trails';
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
  app.bus.on('scene:load', () => {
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
}
