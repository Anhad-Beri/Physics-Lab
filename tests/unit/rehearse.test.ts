import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupHistory } from '../../src/app/historySetup';
import { setupModes } from '../../src/app/modeSetup';
import { setupLessons } from '../../src/app/lessonSetup';
import { setupScenes } from '../../src/app/scenesSetup';
import { setupSteps } from '../../src/app/stepsSetup';
import { setupRehearse, rehearsal, rehearsalSummary, fmtDuration } from '../../src/app/rehearseSetup';
import { LessonStore } from '../../src/lessons/lessonStore';

describe('rehearse mode (spec 05 §7)', () => {
  it('fmtDuration', () => {
    expect(fmtDuration(83_000)).toBe('1:23');
    expect(fmtDuration(3_725_000)).toBe('1:02:05');
  });

  it('record is disabled; summary has duration, scenes visited and steps', async () => {
    let t = 0;
    const app = new App({ bus: new EventBus(), manual: true });
    registerCoreCommands(app);
    let recorded = 0;
    app.commands.register({ name: 'record', label: 'Record', run: () => recorded++ });
    setupHistory(app);
    setupModes(app);
    const api = setupLessons(app, { store: new LessonStore('rehearse-test') });
    const ops = setupScenes(app);
    setupSteps(app);
    setupRehearse(app, () => t);
    await api.ready;
    ops.add('blank');
    ops.add('blank');
    ops.goto(0);
    app.steps!.setSteps([
      { id: 'a', label: 'A', actions: [{ kind: 'wait', ms: 0 }] },
      { id: 'b', label: 'B', actions: [{ kind: 'wait', ms: 0 }] },
    ]);
    app.commands.run('rehearse');
    expect(rehearsal.value.on).toBe(true);
    app.commands.run('record');
    expect(recorded).toBe(0);
    t = 10_000;
    app.commands.run('next'); // step 1
    app.commands.run('next'); // step 2
    t = 30_000;
    app.commands.run('next'); // → scene 2
    t = 45_000;
    app.commands.run('rehearse');
    expect(rehearsal.value.on).toBe(false);
    expect(rehearsalSummary.value).toMatchObject({
      durationMs: 45_000,
      scenes: ['Scene 1', 'Scene 2'],
      sceneMs: [30_000, 15_000],
      steps: 2,
      lessonScenes: 3,
    });
    app.commands.run('record');
    expect(recorded).toBe(1);
  });
});
