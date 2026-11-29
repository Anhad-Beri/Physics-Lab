import { store } from '../core/store';
import { History } from '../lessons/history';
import { loadScene, serializeScene } from '../lessons/sceneIO';
import type { App } from './App';

/** Wire snapshot undo/redo into the app: every mutation path calls app.beforeMutate. */
export function setupHistory(app: App): History {
  const h = new History({
    snapshot: () => serializeScene(app),
    restore: (scene) => {
      const sel = store.selectedId.value;
      for (const id of [...(app.input?.grab.grabs.keys() ?? [])]) app.input?.grab.cancel(id);
      // In Present mode undo is runtime-only: the saved setup stays.
      loadScene(app, scene, { setInitial: store.mode.value === 'edit' });
      if (sel && app.lab.getThing(sel)) app.select(sel);
    },
    now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
    onChange: (u, r) => {
      store.canUndo.value = u;
      store.canRedo.value = r;
    },
  });
  app.history = h;
  store.canUndo.value = false;
  store.canRedo.value = false;
  app.beforeMutate = (label, key) => h.before(label, key);
  app.lab.beforeMutate = (label) => h.before(label);
  app.commands.register({
    name: 'undo',
    label: 'Undo',
    keys: ['Z'],
    run: () => {
      const l = h.undo();
      app.toast(l ? `↶ Undid ${l}` : 'Nothing to undo');
    },
  });
  app.commands.register({
    name: 'redo',
    label: 'Redo',
    keys: ['Shift+Z'],
    run: () => {
      const l = h.redo();
      app.toast(l ? `↷ Redid ${l}` : 'Nothing to redo');
    },
  });
  return h;
}
