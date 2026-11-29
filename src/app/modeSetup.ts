import { effect } from '@preact/signals';
import { store, type AppMode } from '../core/store';
import { loadScene, serializeScene } from '../lessons/sceneIO';
import type { App } from './App';

/**
 * Edit / Present modes and Reset (spec 05 §1–2). In Edit, every change updates the saved setup
 * (`app.initial`); in Present, changes are runtime only and Reset (R) restores the setup (undoable).
 * Starting a recording switches to Present.
 */
export function setupModes(app: App): void {
  if (!app.initial) app.initial = serializeScene(app);
  let pending = false;
  const run = () => {
    if (!pending) return;
    pending = false;
    if (store.mode.value !== 'edit') return;
    // A grab in progress: capture on release instead (thing:change 'grab').
    if (app.input?.grab.grabs.size) return;
    app.initial = serializeScene(app);
  };
  const capture = () => {
    if (pending || store.mode.value !== 'edit') return;
    pending = true;
    queueMicrotask(run);
  };
  /** Take a capture that is still waiting for its microtask now (scene switch, save). */
  app.flushInitial = run;
  const prevBefore = app.beforeMutate;
  app.beforeMutate = (label, key) => {
    prevBefore?.(label, key);
    capture();
  };
  const prevLab = app.lab.beforeMutate;
  app.lab.beforeMutate = (label) => {
    prevLab?.(label);
    capture();
  };
  app.bus.on('thing:change', (e) => {
    if (e.key === 'grab') capture();
  });

  const setMode = (m: AppMode) => {
    if (store.mode.value === m) return;
    store.mode.value = m;
    app.toast(
      m === 'edit' ? '✎ Edit mode: changes update the saved setup' : '▶ Present mode: R resets to the setup',
    );
  };
  app.setMode = setMode;
  app.commands.register({
    name: 'mode',
    label: 'Edit / Present mode',
    run: (args) => setMode((args?.mode as AppMode) ?? (store.mode.value === 'edit' ? 'present' : 'edit')),
  });
  app.commands.register({
    name: 'reset',
    label: 'Reset scene',
    keys: ['R'],
    run: () => {
      const init = app.initial;
      if (!init) return;
      for (const id of [...(app.input?.grab.grabs.keys() ?? [])]) app.input?.grab.cancel(id);
      loadScene(app, init, { setInitial: false });
      app.initial = init;
      app.toast('⟲ Scene reset');
    },
  });
  // Recording switches to Present automatically.
  effect(() => {
    if (store.recorder.value === 'recording' && store.mode.value === 'edit') setMode('present');
  });
}
