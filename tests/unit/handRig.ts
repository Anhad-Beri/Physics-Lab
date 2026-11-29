import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { InputSystem } from '../../src/app/input';
import { setupLock } from '../../src/app/lockSetup';
import { setupPoses } from '../../src/app/posesSetup';
import { setupPoseActions } from '../../src/app/poseActions';
import { setupTwoHand } from '../../src/app/twoHandSetup';
import { setupZoom } from '../../src/app/zoomSetup';
import { FakeHandSource } from '../../src/input/sources/FakeHandSource';
import type { FakeHandSpec } from '../../src/input/synthHand';
import type { GestureEvent } from '../../src/input/types';

/** A manual App with the real input pipeline fed by fake hand fixtures (spec 10: FakeHandSource). */
export function handRig(extra: (app: App) => void = () => {}) {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  app.input = new InputSystem(app);
  setupLock(app);
  setupPoses(app);
  setupPoseActions(app);
  setupTwoHand(app);
  setupZoom(app);
  extra(app);
  const fake = new FakeHandSource(app.input.settings, () => app.palmSign);
  app.input.sources.push(fake);
  const events: GestureEvent[] = [];
  app.input.interaction.listeners.push((e) => events.push(e));
  return {
    app,
    events,
    /** Play a fixture to the end (30 fps frames, ticked at 60 Hz) plus `tailMs`. */
    play(frames: FakeHandSpec[][], tailMs = 100) {
      fake.play(frames, 30);
      const n = Math.ceil((frames.length / 30) * 60) + Math.ceil((tailMs / 1000) * 60);
      for (let i = 0; i < n; i++) app.tick(1000 / 60);
    },
    holds: () => events.filter((e) => e.kind === 'poseHold').map((e) => (e as { pose: string }).pose),
  };
}
