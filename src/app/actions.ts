import { store } from '../core/store';
import type { App } from './App';

/** Core commands available from keyboard, clicker, gestures, toolbar and tests. Later tasks add more. */
export function registerCoreCommands(app: App): void {
  const c = app.commands;
  c.register({
    name: 'release',
    label: 'Release ▶',
    keys: ['Space'],
    run: () => {
      const n = app.lab.release();
      app.toast(n ? `▶ Released ${n} object${n > 1 ? 's' : ''}` : 'Nothing frozen to release');
    },
  });
  c.register({ name: 'pause', label: 'Pause / resume', keys: ['P'], run: () => app.togglePause() });
  c.register({
    name: 'slowmo',
    label: 'Slow motion',
    keys: ['S'],
    run: () => app.setTimeScale(app.clock.cycleSlowMo()),
  });
  c.register({ name: 'frameStep', label: 'Frame step', keys: ['.'], run: () => app.frameStep() });
  c.register({
    name: 'delete',
    label: 'Delete selection',
    keys: ['Del'],
    run: () => {
      const t = app.selected();
      if (!t) return;
      app.lab.remove(t.id);
      app.select(null);
    },
  });
  c.register({
    name: 'escape',
    label: 'Close / deselect / grab tool',
    keys: ['Esc'],
    run: () => {
      if (app.escapeHandlers.some((h) => h())) return;
      if (store.tool.value !== 'grab') app.input?.setTool('grab');
      else app.select(null);
    },
  });
  c.register({
    name: 'tool',
    label: 'Switch tool',
    run: (args) => app.input?.setTool(String(args?.tool ?? 'grab')),
  });
  c.register({ name: 'vectors', label: 'Velocity vectors', run: () => app.setVectors(!app.world.vectors) });
  c.register({ name: 'air', label: 'Air resistance', run: () => app.setAir(!app.lab.world.air) });
}
