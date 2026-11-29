import { effect, signal } from '@preact/signals';
import { settings } from '../core/settings';
import { actionTarget, LAYOUTS, smoothRect, type Corner, type LayoutName } from '../render/layouts';
import type { App } from './App';

/** Current layout (UI mirror of app.layout). */
export const layoutName = signal<LayoutName>('full');

export const LAYOUT_LABELS: Record<LayoutName, string> = {
  full: '🎥 Full: camera + stage',
  board: '🧑‍🏫 Board: stage + bubble',
  side: '◧ Side by side',
  teacher: '👤 Teacher only',
  vertical: '📱 Vertical 9:16',
};

const CORNERS: Corner[] = ['br', 'bl', 'tl', 'tr'];

/**
 * Layouts (spec 07 §1): the `layout` command (toolbar menu, "layout board", step actions, preflight),
 * stored per scene; the teacher bubble corner; the vertical layout's smoothed action region.
 */
export function setupLayout(app: App): void {
  let userCorner = false;
  const set = (n: LayoutName, opts: { quiet?: boolean; mutate?: boolean } = {}) => {
    if (n === app.layout) return true;
    if (opts.mutate !== false) app.beforeMutate?.(`layout ${n}`);
    app.layout = n;
    layoutName.value = n;
    app.bus.emit('layout:change', { layout: n });
    if (!opts.quiet) app.toast(LAYOUT_LABELS[n]);
    return true;
  };
  app.commands.register({
    name: 'layout',
    label: 'Layout',
    run: (a) => {
      const n = String(a?.layout ?? a?.name ?? '');
      if (!(LAYOUTS as readonly string[]).includes(n)) {
        app.toast(`Layouts: ${LAYOUTS.join(', ')}`, 'info');
        return false;
      }
      return set(n as LayoutName);
    },
  });
  app.commands.register({
    name: 'bubbleCorner',
    label: 'Move the teacher bubble',
    run: (a) => {
      const c = a?.corner as Corner | undefined;
      app.bubbleCorner = c && CORNERS.includes(c) ? c : CORNERS[(CORNERS.indexOf(app.bubbleCorner) + 1) % 4];
      userCorner = true;
      return true;
    },
  });
  // Left-handed mode swaps the default bubble corner.
  effect(() => {
    const left = settings.value.hands.leftHanded;
    if (!userCorner) app.bubbleCorner = left ? 'bl' : 'br';
  });
  app.bus.on('scene:load', () => set(app.scene?.layout ?? 'full', { quiet: true, mutate: false }));

  // Vertical: follow the action (moving things + selection), smoothed.
  app.hooks.frame.push(() => {
    const pts: { at: { x: number; y: number }; r: number }[] = [];
    const sel = app.selected();
    for (const t of app.lab.things) {
      if (t.hidden) continue;
      const b = t.bodies[0];
      const moving = b && !b.isStatic && Math.hypot(b.velocity.x, b.velocity.y) > 0.3;
      if (moving || t === sel) pts.push({ at: app.lab.position(t), r: app.lab.radius(t) });
    }
    const target = actionTarget(pts);
    if (!target) return;
    app.actionRegion = app.actionRegion ? smoothRect(app.actionRegion, target) : target;
  });
}
