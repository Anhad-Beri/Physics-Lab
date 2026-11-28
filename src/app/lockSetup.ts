import { store } from '../core/store';
import { LockStage } from '../input/stages/lock';
import type { App } from './App';

/** Gesture lock: recognizer stage, L key, recorded 🔒 HUD badge, cursor hold ring. */
export function setupLock(app: App): LockStage {
  const input = app.input!;
  const r = input.recognizer;
  const lock = new LockStage();
  lock.onChange = (locked) => {
    store.gestureLocked.value = locked;
    app.toast(
      locked ? '🔒 Gestures locked: show an open palm for 1 s to unlock' : '🔓 Gestures unlocked',
      'info',
    );
    app.bus.emit('gesture:event', { kind: locked ? 'lock' : 'unlock' });
  };
  r.stages.unshift(lock);
  app.commands.register({ name: 'lock', label: 'Gesture lock', keys: ['L'], run: () => lock.toggle(r) });
  app.badgeProviders.push(() => (r.locked ? '🔒 LOCKED' : null));
  const prev = app.cursorProgress;
  app.cursorProgress = (hand) => {
    const p = lock.progress(hand, app.now, r);
    return p > 0.05 ? { progress: p, icon: r.locked ? '🔓' : '🔒' } : prev(hand);
  };
  return lock;
}
