import type { Thing, Vec } from '../core/types';
import { drawStyle } from '../drawing/tools';
import { mainBody } from '../equipment/base';
import { LINK_TYPES, type LinkEnd } from '../equipment/links';
import type { App } from './App';

const LINKS = new Set(Object.values(LINK_TYPES));

/** Endpoint under a stage point: the thing's body frame offset, or a fixed world point. */
export function endAt(app: App, p: Vec): LinkEnd {
  const hit = app.lab.thingAt(p, (t: Thing) => !LINKS.has(t.type) && t.bodies.length > 0);
  const b = hit && mainBody(hit.thing);
  if (!hit || !b) return { id: null, off: { x: p.x, y: p.y } };
  const dx = p.x - b.position.x;
  const dy = p.y - b.position.y;
  const c = Math.cos(-b.angle);
  const s = Math.sin(-b.angle);
  // Attach at the centre for small round things (bobs, balls): a clean pendulum is what teachers expect.
  const r = Math.min(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y) / 2;
  if (Math.hypot(dx, dy) < r * 0.5) return { id: hit.thing.id, off: { x: 0, y: 0 } };
  return { id: hit.thing.id, off: { x: dx * c - dy * s, y: dx * s + dy * c } };
}

/** Attach tool (spec 03 §9): a stroke from A to B connects what's under each end. */
export function setupAttach(app: App): void {
  app.strokeHandlers.set('attach', (s) => {
    const a = endAt(app, s.raw[0]);
    const b = endAt(app, s.raw[s.raw.length - 1]);
    if (!a.id && !b.id) {
      app.toast('Start or end the line on an object to attach it', 'warn');
      return;
    }
    if (a.id && a.id === b.id) {
      app.toast('Draw from one object to another (or to empty space for a fixed point)', 'warn');
      return;
    }
    const kind = drawStyle.attachKind.value;
    const t = app.lab.add(LINK_TYPES[kind], s.raw[0], { a, b });
    app.select(t.id);
  });
}
