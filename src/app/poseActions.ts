import type { GestureEvent } from '../input/types';
import type { App } from './App';

/** Types that fire instead of release on 👍 (launchers arrive with their equipment). */
export const FIRE_TYPES = new Set(['launcher', 'cannon', 'rocket']);

/** What 👍 does right now: reveal a card, fire a launcher, or release frozen things. */
export function thumbsUpContext(app: App): 'reveal' | 'fire' | 'release' {
  if (app.cardPhase?.() === 'asking' || app.cardPhase?.() === 'revealed') return 'reveal';
  const sel = app.selected();
  const launcher =
    sel && FIRE_TYPES.has(sel.type) ? sel : app.lab.things.find((t) => FIRE_TYPES.has(t.type) && !t.hidden);
  if (launcher && app.commands.has('fire')) return 'fire';
  return 'release';
}

/**
 * What fired pose holds do (spec 02 §4.4). One dispatcher so each hold does exactly one thing.
 * - fist → toggle pause (T077)
 * - peace → next step / scene; peace swipe left → previous (T079)
 * - callMe → instant replay (replaySetup); point → inspect (inspectSetup), laser (laserSetup)
 * - thumbsUp → reveal card / fire launcher / release (T078; Release is card-aware, see cardSetup)
 */
export function setupPoseActions(app: App): void {
  app.input?.interaction.listeners.push((e: GestureEvent) => {
    // ✌️ swipe left → previous step / scene.
    if (e.kind === 'poseSwipe' && e.pose === 'peace' && e.dir === 'left') {
      app.commands.run('prev');
      return;
    }
    if (e.kind !== 'poseHold') return;
    switch (e.pose) {
      case 'fist':
        app.togglePause();
        app.toast(app.clock.paused ? '✊ Paused' : '✊ Resumed');
        break;
      case 'peace':
        app.commands.run('next');
        break;
      case 'thumbsUp': {
        const what = thumbsUpContext(app);
        if (what === 'fire') app.commands.run('fire');
        else app.commands.run('release');
        break;
      }
    }
  });
}
