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
import { setupNotes, currentNotes, sceneNotes } from '../../src/app/notesSetup';
import { LessonStore } from '../../src/lessons/lessonStore';
import { serializeScene } from '../../src/lessons/sceneIO';

let n = 0;
async function setup() {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupHistory(app);
  setupModes(app);
  const api = setupLessons(app, { store: new LessonStore(`notes-test-${n++}`) });
  const ops = setupScenes(app);
  setupSteps(app);
  setupNotes(app);
  await api.ready;
  return { app, ops };
}

describe('speaker notes (spec 05 §5)', () => {
  it('scene notes are saved with the scene and follow scene changes', async () => {
    const { app, ops } = await setup();
    app.commands.run('setNotes', { text: '**Ask** first' });
    expect(serializeScene(app).notes).toBe('**Ask** first');
    expect(app.initial!.notes).toBe('**Ask** first');
    ops.add('blank');
    expect(sceneNotes.value).toBe('');
    ops.goto(0);
    expect(sceneNotes.value).toBe('**Ask** first');
  });

  it('step notes show while that step is current', async () => {
    const { app } = await setup();
    app.steps!.setSteps([
      { id: 'a', label: 'One', actions: [{ kind: 'wait', ms: 0 }] },
      { id: 'b', label: 'Two', actions: [{ kind: 'wait', ms: 0 }] },
    ]);
    app.commands.run('setStepNotes', { index: 1, text: 'Point at the ramp' });
    expect(currentNotes.value.step).toBe('');
    app.commands.run('next');
    app.commands.run('next');
    expect(currentNotes.value).toMatchObject({ step: 'Point at the ramp', stepLabel: 'Two' });
    expect(serializeScene(app).steps[1].notes).toBe('Point at the ramp');
  });
});
