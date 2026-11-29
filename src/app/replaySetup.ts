import type { BodySample } from '../teaching/replay';
import { ReplayBuffer } from '../teaching/replay';
import type { Lab } from '../sim/lab';
import type { App } from './App';

/** Every dynamic body of the lab as replay samples (key = thing id # body index). */
export function* labSamples(lab: Lab): Generator<BodySample> {
  for (const t of lab.things) {
    for (let i = 0; i < t.bodies.length; i++) {
      const b = t.bodies[i];
      if (b.isStatic) continue;
      yield { key: `${t.id}#${i}`, x: b.position.x, y: b.position.y, angle: b.angle };
    }
  }
}

/** Record the replay buffer after every fixed step (spec 04 §2). Replay/scrubber build on it. */
export function setupReplay(app: App): ReplayBuffer {
  const buf = new ReplayBuffer();
  app.replay = buf;
  app.hooks.postStep.push(() => buf.record(app.lab.simTime, labSamples(app.lab)));
  // A new scene starts a new history of motion.
  app.bus.on('scene:load', () => buf.clear());
  return buf;
}
