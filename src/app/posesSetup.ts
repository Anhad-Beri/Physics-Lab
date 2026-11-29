import { PoseStage } from '../input/stages/poses';
import type { GestureEvent } from '../input/types';
import type { App } from './App';

/**
 * Pose holds (spec 02 §4.4): adds the PoseStage after the lock stage, shows hold progress as a ring
 * with the pose icon next to the cursor, and republishes fired holds as 'gesture:pose' bus events
 * (hand = index of the hand in this frame) for the features that react to them.
 */
export function setupPoses(app: App): PoseStage | null {
  const input = app.input;
  if (!input) return null;
  const stage = new PoseStage();
  const r = input.recognizer;
  const lockAt = r.stages.findIndex((s) => s.name === 'lock');
  r.stages.splice(lockAt + 1, 0, stage);
  const prev = app.cursorProgress;
  app.cursorProgress = (hand) => {
    const mine = stage.progress(hand, app.now, r);
    const other = prev(hand);
    if (mine && mine.p > 0.05 && (!other || mine.p >= other.progress))
      return { progress: mine.p, icon: mine.icon };
    return other;
  };
  input.interaction.listeners.push((e: GestureEvent) => {
    if (e.kind !== 'poseHold') return;
    const idx = Math.max(
      0,
      input.frames.findIndex((f) => f.id === e.hand),
    );
    app.bus.emit('gesture:pose', { pose: e.pose, hand: idx });
    app.bus.emit('gesture:event', { kind: `pose:${e.pose}`, at: e.at });
  });
  app.poses = stage;
  return stage;
}
