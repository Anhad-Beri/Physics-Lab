import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { holdPose, swipe, seq, gap } from '../fixtures/hands';
import { setupHistory } from '../../src/app/historySetup';
import { setupModes } from '../../src/app/modeSetup';
import { setupLessons, sceneIndex } from '../../src/app/lessonSetup';
import { setupScenes } from '../../src/app/scenesSetup';
import { setupSteps } from '../../src/app/stepsSetup';
import { LessonStore } from '../../src/lessons/lessonStore';

let n = 0;
async function lessonRig() {
  let ready: Promise<void> = Promise.resolve();
  const rig = handRig((app) => {
    setupHistory(app);
    setupModes(app);
    ready = setupLessons(app, { store: new LessonStore(`peace-${n++}`) }).ready;
    setupScenes(app);
    setupSteps(app);
  });
  await ready;
  rig.app.scenes!.add('blank');
  rig.app.scenes!.add('blank');
  rig.app.scenes!.goto(0);
  return rig;
}

describe('peace hold → next, peace swipe left → previous (T079)', () => {
  it('peace hold moves to the next scene; a left swipe goes back', async () => {
    const { play, events } = await lessonRig();
    play(seq(gap(100), holdPose('peace', { x: 800, y: 450 }, 600)));
    expect(sceneIndex.value).toBe(1);
    play(seq(gap(300), holdPose('peace', { x: 800, y: 450 }, 600)));
    expect(sceneIndex.value).toBe(2);
    play(seq(gap(300), swipe('peace', { x: 1100, y: 450 }, { x: 700, y: 460 }, 300), gap(200)));
    expect(events.some((e) => e.kind === 'poseSwipe' && e.dir === 'left')).toBe(true);
    expect(sceneIndex.value).toBe(1);
  });

  it('a slow or short sideways peace does not count as a swipe; a right swipe does nothing', async () => {
    const { play, events } = await lessonRig();
    // 200 px only.
    play(seq(gap(100), swipe('peace', { x: 1000, y: 450 }, { x: 800, y: 450 }, 300), gap(200)));
    expect(events.some((e) => e.kind === 'poseSwipe')).toBe(false);
    // 400 px but over 1.5 s (too slow; and not still enough to hold).
    play(seq(gap(300), swipe('peace', { x: 1100, y: 450 }, { x: 700, y: 450 }, 1500), gap(200)));
    expect(events.some((e) => e.kind === 'poseSwipe')).toBe(false);
    expect(sceneIndex.value).toBe(0);
    play(seq(gap(300), swipe('peace', { x: 600, y: 450 }, { x: 1000, y: 450 }, 300), gap(200)));
    expect(sceneIndex.value).toBe(0);
  });

  it('steps come before scenes', async () => {
    const { app, play } = await lessonRig();
    app.steps!.setSteps([{ id: 'a', label: 'A', actions: [{ kind: 'wait', ms: 0 }] }]);
    play(seq(gap(100), holdPose('peace', { x: 800, y: 450 }, 600)));
    expect(sceneIndex.value).toBe(0);
    play(seq(gap(300), holdPose('peace', { x: 800, y: 450 }, 600)));
    expect(sceneIndex.value).toBe(1);
  });
});
