import { fire } from '../equipment/launcher';
import type { Thing } from '../core/types';
import { FIRE_TYPES } from './poseActions';
import type { App } from './App';

/** The launcher to fire: the selected one, else the first visible one. */
export function activeLauncher(app: App): Thing | undefined {
  const sel = app.selected();
  if (sel && FIRE_TYPES.has(sel.type)) return sel;
  return app.lab.things.find((t) => FIRE_TYPES.has(t.type) && !t.hidden);
}

/**
 * Fire (spec 01 §5.4): the `fire` command (👍 via poseActions, the panel's Fire button, voice), and
 * Space fires when there is a launcher and nothing frozen to release (or a launcher is selected).
 */
export function setupLauncher(app: App): void {
  app.commands.register({
    name: 'fire',
    label: 'Fire the launcher',
    run: () => {
      const t = activeLauncher(app);
      if (!t) {
        app.toast('Add a launcher first (menu → Mechanics)', 'info');
        return;
      }
      app.beforeMutate?.('fire');
      fire(t, app.lab);
      app.bus.emit('launcher:fire', { id: t.id });
    },
  });
  const release = app.commands.get('release');
  if (!release) return;
  app.commands.register({
    ...release,
    label: 'Release ▶ / fire',
    run: (args) => {
      const sel = app.selected();
      const waiting = app.lab.things.some((t) => (t.frozen || t.hover) && !t.hidden);
      if (activeLauncher(app) && ((sel && FIRE_TYPES.has(sel.type)) || !waiting)) app.commands.run('fire');
      else release.run(args);
    },
  });
}
