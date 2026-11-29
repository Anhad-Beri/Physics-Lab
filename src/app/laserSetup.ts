import { settings } from '../core/settings';
import { store } from '../core/store';
import { LaserTrail, drawLaser } from '../drawing/laser';
import type { Tool } from '../input/interaction';
import type { GestureEvent } from '../input/types';
import type { Layer } from '../render/renderer';
import type { App } from './App';

/**
 * Laser pointer (spec 03 §4): while the Laser tool is active every cursor leaves a 0.8 s fading trail;
 * with "laser on point" (setting, default on) the `point` pose does the same with any tool.
 * Recorded (stage layer), never stored.
 */
export function setupLaser(app: App): LaserTrail {
  const trail = new LaserTrail();
  const input = app.input!;
  const tool: Tool = {
    name: 'laser',
    // Capture presses so pointing at things never grabs or draws.
    press: (e) => {
      trail.push(e.hand, e.at, app.now);
      return true;
    },
    move: (e) => trail.push(e.hand, e.at, app.now),
    update: (now) => {
      for (const f of input.frames) trail.push(f.id, f.cursor, now);
    },
    deactivate: () => trail.clear(),
  };
  input.interaction.addTool(tool);
  app.drawTools?.delete('laser');
  // Point-pose hook: the pose stage (T076) emits `point` events.
  input.interaction.listeners.push((e: GestureEvent) => {
    // A moving point draws; a still one keeps the dot alive once the trail has started.
    if (e.kind === 'point' && settings.value.hands.laser && (e.moving || trail.has(e.hand, app.now)))
      trail.push(e.hand, e.at, app.now);
  });

  const layer: Layer = {
    name: 'laser',
    order: 128,
    enabled: () => !trail.empty || store.tool.value === 'laser',
    draw(g, f) {
      const colour = f.rc.theme.name === 'chalkboard' ? '#2de2c8' : '#ff3b4a';
      drawLaser(g, trail.trailsAt(app.now), colour);
    },
  };
  app.addLayer(layer);
  app.laser = trail;
  return trail;
}
