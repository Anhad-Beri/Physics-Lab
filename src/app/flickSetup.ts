import Matter from 'matter-js';
import type { Vec } from '../core/types';
import type { GestureEvent } from '../input/types';
import type { App } from './App';

/** Velocity change per finger speed (dimensionless) and its cap (spec 02 §4.5). */
export const FLICK_GAIN = 0.5;
export const FLICK_MAX_MS = 12;
/** The fingertip path checked for things: the last ~70 ms (covers a 30 fps frame gap). */
const PATH_S = 0.07;
/** A thing is flicked at most once per this long by the same hand. */
export const FLICK_ONCE_MS = 500;

/**
 * Flick (setting, off by default): a fast pointing fingertip passing through a dynamic thing gives it
 * a velocity change ∝ the finger velocity (× FLICK_GAIN, capped at 12 m/s), in the flick direction.
 */
export function setupFlick(app: App): void {
  const recent = new Map<string, number>(); // hand:thing → time flicked
  app.input?.interaction.listeners.push((e: GestureEvent) => {
    if (e.kind !== 'flick') return;
    for (const [k, t] of recent) if (app.now - t > FLICK_ONCE_MS) recent.delete(k);
    const from: Vec = { x: e.at.x - e.vel.x * PATH_S, y: e.at.y - e.vel.y * PATH_S };
    const n = 12;
    for (let i = n; i >= 0; i--) {
      const p = { x: from.x + ((e.at.x - from.x) * i) / n, y: from.y + ((e.at.y - from.y) * i) / n };
      const hit = app.lab.thingAt(
        p,
        (t) => !t.frozen && !t.hover && !t.locked && !recent.has(`${e.hand}:${t.id}`),
      );
      const body = hit?.body ?? hit?.thing.bodies[0];
      if (!hit || !body || body.isStatic) continue;
      const speed = Math.hypot(e.vel.x, e.vel.y) / 100; // m/s
      const dv = Math.min(FLICK_MAX_MS, speed * FLICK_GAIN);
      const k = ((dv / speed) * (100 / 60)) / 100; // px/s → px/step, scaled to dv
      recent.set(`${e.hand}:${hit.thing.id}`, app.now);
      app.beforeMutate?.(`flick ${hit.thing.name}`);
      Matter.Body.setVelocity(body, { x: body.velocity.x + e.vel.x * k, y: body.velocity.y + e.vel.y * k });
      Matter.Sleeping.set(body, false);
      app.bus.emit('gesture:event', { kind: 'flick', at: e.at });
      return;
    }
  });
}
