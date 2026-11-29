import { clamp } from '../core/math';
import { roundRect } from '../render/draw';
import type { Layer } from '../render/renderer';
import { RadialMenu, type Experiment } from './menu';
import type { App } from './App';

/** Experiments shown in the menu's Experiments ring (filled by presets, T022+). */
export const experimentRegistry: (Experiment & { run(app: App): void })[] = [];

/** Create the radial menu, route gestures to it, register commands and draw it on the stage (recorded). */
export function setupMenu(app: App): RadialMenu {
  const input = app.input!;
  const menu = new RadialMenu({
    spawn: (type, at) => {
      const p = app.lab.freeSpot(at.x, at.y);
      const t = app.lab.add(type, p);
      app.select(t.id);
    },
    tool: (name) => input.setTool(name),
    experiment: (id) => experimentRegistry.find((e) => e.id === id)?.run(app),
    experiments: () => experimentRegistry,
    hands: () => input.frames.map((f) => ({ id: f.id, at: f.cursor, source: f.source })),
    now: () => app.now,
  });
  menu.onHoldOpen = (hand) => input.interaction.captureHand(hand, menu);
  input.interaction.interceptors.push(menu);
  app.menu = menu;
  app.hooks.interaction.push(() => menu.update());
  const prevProgress = app.cursorProgress;
  app.cursorProgress = (hand) => {
    const p = menu.open ? menu.dwellProgress(hand) : 0;
    return p > 0 ? { progress: p } : prevProgress(hand);
  };
  app.escapeHandlers.unshift(() => {
    if (!menu.open) return false;
    menu.close();
    return true;
  });
  const lastPointer = () => input.frames.find((f) => f.source === 'mouse')?.cursor;
  app.commands.register({
    name: 'menu',
    label: 'Equipment menu',
    keys: ['E'],
    run: () => menu.toggle(lastPointer()),
  });
  app.commands.register({
    name: 'experiments',
    label: 'Experiments',
    run: () => {
      menu.show(lastPointer());
      const e = menu.entries().find((x) => x.id === 'cat:experiments');
      if (e) menu.choose(e);
    },
  });
  window.addEventListener(
    'keydown',
    (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (!menu.open || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (menu.key(e.key)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { capture: true },
  );
  app.addLayer(menuLayer(app, menu));
  return menu;
}

function menuLayer(app: App, menu: RadialMenu): Layer {
  return {
    name: 'menu',
    order: 120,
    enabled: () => menu.open,
    draw(c, f) {
      const t = f.rc.theme;
      const k = app.reducedMotion ? 1 : clamp((app.now - menu.openedAt) / 160, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      const sc = 0.75 + 0.25 * e;
      c.save();
      c.globalAlpha = e;
      c.translate(menu.x, menu.y);
      c.scale(sc, sc);
      c.translate(-menu.x, -menu.y);
      c.beginPath();
      c.arc(menu.x, menu.y, menu.radius, 0, Math.PI * 2);
      c.fillStyle = 'rgba(8,11,20,.78)';
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,.12)';
      c.lineWidth = 1;
      c.stroke();
      const title = menu.page.kind === 'root' ? 'EQUIP' : menu.page.cat.toUpperCase();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = t.textDim;
      c.font = '600 12px system-ui, sans-serif';
      c.fillText(title, menu.x, menu.y - 44);
      const focused = menu.focusedId();
      for (const it of menu.entries()) {
        const hot = it.id === menu.hover || it.id === focused;
        c.beginPath();
        c.arc(it.x, it.y, it.r, 0, Math.PI * 2);
        c.fillStyle =
          it.kind === 'close'
            ? 'rgba(255,255,255,.08)'
            : hot
              ? 'rgba(124,240,197,.28)'
              : 'rgba(255,255,255,.07)';
        c.fill();
        c.strokeStyle = hot
          ? t.accent
          : it.kind === 'category'
            ? 'rgba(255,207,90,.35)'
            : 'rgba(255,255,255,.18)';
        c.lineWidth = hot ? 2.5 : 1.5;
        c.stroke();
        c.fillStyle = t.text;
        c.font = `${it.kind === 'close' ? 600 : 400} ${it.kind === 'close' ? 18 : 24}px system-ui, "Segoe UI Emoji", sans-serif`;
        c.fillText(it.icon, it.x, it.y - (it.kind === 'close' ? 0 : 4));
        if (it.kind !== 'close') {
          c.font = '600 10px system-ui, sans-serif';
          const label = it.label.length > 13 ? `${it.label.slice(0, 12)}…` : it.label;
          const w = c.measureText(label).width + 8;
          if (hot) {
            c.fillStyle = 'rgba(8,11,20,.9)';
            roundRect(c, it.x - w / 2, it.y + it.r - 4, w, 15, 5);
            c.fill();
          }
          c.fillStyle = hot ? t.accent : t.textDim;
          c.fillText(label, it.x, it.y + it.r + 3.5);
        }
      }
      c.restore();
    },
  };
}
