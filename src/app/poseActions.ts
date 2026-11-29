import type { GestureEvent } from '../input/types';
import type { App } from './App';

/**
 * What fired pose holds do (spec 02 §4.4). One dispatcher so each hold does exactly one thing.
 * - fist → toggle pause (T077)
 */
export function setupPoseActions(app: App): void {
  app.input?.interaction.listeners.push((e: GestureEvent) => {
    if (e.kind !== 'poseHold') return;
    switch (e.pose) {
      case 'fist':
        app.togglePause();
        app.toast(app.clock.paused ? '✊ Paused' : '✊ Resumed');
        break;
    }
  });
}
