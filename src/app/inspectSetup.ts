import { signal } from '@preact/signals';
import { STAGE_W } from '../core/units';
import type { Vec } from '../core/types';
import { readoutFor } from '../equipment/readoutFor';
import type { Layer } from '../render/renderer';
import type { App } from './App';

/** How long an inspect card lingers after the pointer leaves (spec 04 §10). */
export const INSPECT_LINGER_MS = 800;

/** The inspected thing and until when it shows (app.now ms). */
export const inspect = signal<{ thingId: string; until: number; by: 'alt' | number } | null>(null);

/**
 * Inspect cards: hover with Alt (mouse), or hold a `point` pose on a thing (pose stage emits
 * 'gesture:pose' { pose: 'point' }), → a compact readout card next to the thing while the pointer
 * stays on it, plus 0.8 s.
 */
export function setupInspect(app: App): void {
  let alt = false;
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Alt') alt = true;
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Alt') alt = false;
    });
    window.addEventListener('blur', () => (alt = false));
  }
  /** Test / remote hook: inspect what is under a stage point. */
  app.commands.register({
    name: 'inspect',
    label: 'Inspect',
    run: (args) => {
      const at = { x: Number(args?.x), y: Number(args?.y) };
      const hit = Number.isFinite(at.x) && Number.isFinite(at.y) ? app.lab.thingAt(at) : null;
      const id = hit?.thing.id ?? (typeof args?.thingId === 'string' ? args.thingId : null);
      inspect.value = id ? { thingId: id, until: app.now + INSPECT_LINGER_MS, by: 'alt' } : null;
    },
  });
  app.bus.on('gesture:pose', ({ pose, hand }) => {
    if (pose !== 'point') return;
    const c = app.input?.frames[hand]?.cursor;
    const hit = c ? app.lab.thingAt(c) : null;
    if (hit) inspect.value = { thingId: hit.thing.id, until: app.now + INSPECT_LINGER_MS, by: hand };
  });

  const pointerOn = (id: string, by: 'alt' | number): boolean => {
    const frames = app.input?.frames ?? [];
    const f = by === 'alt' ? frames.find((q) => q.source === 'mouse') : frames[by];
    if (!f || (by === 'alt' && !alt)) return false;
    return app.lab.thingAt(f.cursor)?.thing.id === id;
  };

  app.hooks.frame.push(() => {
    const now = app.now;
    // Alt + hover starts (or moves) an inspect card.
    if (alt) {
      const m = app.input?.frames.find((q) => q.source === 'mouse');
      const hit = m ? app.lab.thingAt(m.cursor) : null;
      if (hit && inspect.value?.thingId !== hit.thing.id)
        inspect.value = { thingId: hit.thing.id, until: now + INSPECT_LINGER_MS, by: 'alt' };
    }
    const cur = inspect.value;
    if (!cur) return;
    if (!app.lab.getThing(cur.thingId)) inspect.value = null;
    else if (pointerOn(cur.thingId, cur.by)) cur.until = now + INSPECT_LINGER_MS;
    else if (now > cur.until) inspect.value = null;
  });

  const layer: Layer = {
    name: 'inspect',
    order: 112,
    enabled: () => !!inspect.value,
    draw(g, f) {
      const cur = inspect.value!;
      const t = app.lab.getThing(cur.thingId);
      if (!t) return;
      const lines = [t.name, ...readoutFor(t, f.rc)];
      const big = f.rc.bigText;
      const fs = big ? 15 : 12;
      g.save();
      g.font = `600 ${fs}px ui-monospace, Menlo, Consolas, monospace`;
      const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 20;
      const h = lines.length * (fs + 6) + 12;
      const b = t.bodies[0]?.bounds;
      const p: Vec = b ? { x: b.max.x + 14, y: b.min.y } : app.lab.position(t);
      const x = p.x + w > STAGE_W - 8 ? Math.max(8, (b?.min.x ?? p.x) - w - 14) : p.x;
      const y = Math.max(8, p.y - 8);
      // Fade out over the linger time once the pointer has left.
      g.globalAlpha = Math.min(1, Math.max(0.2, (cur.until - f.rc.now) / INSPECT_LINGER_MS + 0.2));
      g.fillStyle = f.rc.theme.panel;
      g.strokeStyle = f.rc.theme.panelBorder;
      g.beginPath();
      g.roundRect(x, y, w, h, 8);
      g.fill();
      g.stroke();
      g.textAlign = 'left';
      g.textBaseline = 'top';
      lines.forEach((l, i) => {
        g.fillStyle = i === 0 ? f.rc.theme.accent : f.rc.theme.text;
        g.fillText(l, x + 10, y + 8 + i * (fs + 6));
      });
      g.restore();
    },
  };
  app.addLayer(layer);
}
