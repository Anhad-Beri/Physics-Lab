import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { store } from '../core/store';
import type { Thing, TwoHandGesture, TwoHandStart, Vec } from '../core/types';
import { getDef } from '../equipment/registry';
import { TwoHandStage } from '../input/stages/twoHand';
import type { GestureEvent } from '../input/types';
import { tag } from '../render/draw';
import type { App } from './App';

type TwoEvt = Extract<GestureEvent, { kind: 'twoHandStart' | 'twoHandUpdate' | 'twoHandEnd' }>;

/** Live two-hand label ("×1.4 · 35°") and where to show it; null when idle. */
export const twoHandLabel = signal<{ text: string; at: Vec } | null>(null);

const mid = (a: Vec, b: Vec): Vec => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const angleDeg = (a: Vec, b: Vec) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

/** Pure gesture maths: scale, rotation (deg, (−180, 180]) and shift since the start. */
export function twoHandGesture(start: TwoHandStart, a: Vec, b: Vec, scaleMass = false): TwoHandGesture {
  const d0 = Math.max(1, Math.hypot(start.b.x - start.a.x, start.b.y - start.a.y));
  let rot = angleDeg(a, b) - angleDeg(start.a, start.b);
  while (rot > 180) rot -= 360;
  while (rot <= -180) rot += 360;
  const m0 = mid(start.a, start.b);
  const m = mid(a, b);
  return {
    a,
    b,
    start,
    scale: Math.hypot(b.x - a.x, b.y - a.y) / d0,
    rotation: rot,
    shift: { x: m.x - m0.x, y: m.y - m0.y },
    scaleMass,
  };
}

/** Handlers for a two-hand gesture that starts on empty space (view zoom, T085). */
export interface TwoHandFallback {
  start(e: TwoEvt): void;
  update(e: TwoEvt): void;
  end(e: TwoEvt): void;
}

/**
 * TwoHandTool (spec 02 §5): a two-hand pinch on a thing stretches / rotates / resizes it through its
 * EquipmentDef.twoHand (relative to the start), with a live recorded label. Grabs that the two
 * pinches started are cancelled. On empty space it hands over to `app.twoHandFallback`.
 */
export function setupTwoHand(app: App): TwoHandStage | null {
  const input = app.input;
  if (!input) return null;
  const stage = new TwoHandStage();
  const r = input.recognizer;
  r.stages.push(stage);
  let cur: { thing: Thing; start: TwoHandStart } | null = null;
  let empty = false;

  const target = (a: Vec, b: Vec): Thing | null => {
    const ok = (t: Thing) => !t.locked && !t.hidden && !!getDef(t.type)?.twoHand;
    for (const p of [mid(a, b), a, b]) {
      const h = app.lab.thingAt(p, ok);
      if (h) return h.thing;
    }
    return null;
  };

  input.interaction.listeners.push((e: GestureEvent) => {
    if (e.kind === 'twoHandStart') {
      const t = target(e.a, e.b);
      if (!t) {
        empty = true;
        app.twoHandFallback?.start(e);
        return;
      }
      for (const h of e.hands) input.interaction.cancelHand(h);
      const body = t.bodies[0];
      app.beforeMutate?.(`two-hand ${t.name}`);
      cur = {
        thing: t,
        start: {
          a: { ...e.a },
          b: { ...e.b },
          props: structuredClone(t.data),
          pos: body ? { ...body.position } : app.lab.position(t),
          angle: body?.angle ?? 0,
        },
      };
      app.select(t.id);
      twoHandLabel.value = { text: '×1.0 · 0°', at: mid(e.a, e.b) };
    } else if (e.kind === 'twoHandUpdate') {
      if (empty) return app.twoHandFallback?.update(e);
      if (!cur) return;
      const def = getDef(cur.thing.type);
      const g = twoHandGesture(cur.start, e.a, e.b, settings.value.physics.scaleMassWithSize);
      const text = def?.twoHand?.(cur.thing, g, app.lab);
      twoHandLabel.value = {
        text: text || `×${g.scale.toFixed(1)} · ${Math.round(g.rotation)}°`,
        at: mid(e.a, e.b),
      };
      store.thingVersion.value++;
    } else if (e.kind === 'twoHandEnd') {
      if (empty) {
        empty = false;
        return app.twoHandFallback?.end(e);
      }
      if (cur) app.bus.emit('thing:change', { id: cur.thing.id, key: 'twoHand' });
      cur = null;
      twoHandLabel.value = null;
    }
  });

  // Recorded label above the hands' midpoint.
  app.addLayer({
    name: 'twoHand',
    order: 119,
    enabled: () => !!twoHandLabel.value,
    draw(g) {
      const l = twoHandLabel.value;
      if (l) tag(g, l.at.x, l.at.y - 60, l.text, 1.4);
    },
  });
  app.twoHandStage = stage;
  return stage;
}
