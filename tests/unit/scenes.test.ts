import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupHistory } from '../../src/app/historySetup';
import { setupModes } from '../../src/app/modeSetup';
import { setupLessons, lesson, sceneIndex } from '../../src/app/lessonSetup';
import { setupScenes } from '../../src/app/scenesSetup';
import { LessonStore } from '../../src/lessons/lessonStore';

let n = 0;
async function setup() {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupHistory(app);
  setupModes(app);
  const api = setupLessons(app, { store: new LessonStore(`scenes-test-${n++}`) });
  const ops = setupScenes(app);
  await api.ready;
  return { app, ops };
}
const titles = () => lesson.value!.scenes.map((s) => s.title);
const flush = () => Promise.resolve();

describe('lesson scenes (spec 05 §1)', () => {
  it('add blank / duplicate inserts after the current scene and goes to it', async () => {
    const { app, ops } = await setup();
    const changes: number[] = [];
    app.bus.on('scene:change', (e) => changes.push(e.index));
    app.lab.add('box', { x: 500, y: 600 }, {});
    await flush();
    ops.add('duplicate');
    expect(sceneIndex.value).toBe(1);
    expect(app.lab.things.map((t) => t.type)).toEqual(['box']);
    ops.add('blank');
    expect(sceneIndex.value).toBe(2);
    expect(app.lab.things).toHaveLength(0);
    expect(lesson.value!.scenes).toHaveLength(3);
    expect(changes).toEqual([1, 2]);
    // Going back shows the earlier scene's things (the outgoing scene is folded in first).
    app.lab.add('ball', { x: 300, y: 300 }, {});
    await flush();
    ops.goto(0);
    expect(app.lab.things.map((t) => t.type)).toEqual(['box']);
    ops.goto(2);
    expect(app.lab.things.map((t) => t.type)).toEqual(['ball']);
  });

  it('reorder keeps the current scene current; rename; delete; Z undoes structure', async () => {
    const { app, ops } = await setup();
    ops.rename(0, 'Intro');
    ops.add('blank');
    ops.rename(1, 'Ramp');
    ops.add('blank');
    ops.rename(2, 'Pendulum');
    expect(titles()).toEqual(['Intro', 'Ramp', 'Pendulum']);
    expect(sceneIndex.value).toBe(2);
    ops.move(2, 0);
    expect(titles()).toEqual(['Pendulum', 'Intro', 'Ramp']);
    expect(sceneIndex.value).toBe(0);
    ops.remove(2);
    expect(titles()).toEqual(['Pendulum', 'Intro']);
    app.commands.run('undo');
    expect(titles()).toEqual(['Pendulum', 'Intro', 'Ramp']);
    app.commands.run('undo');
    expect(titles()).toEqual(['Intro', 'Ramp', 'Pendulum']);
    expect(sceneIndex.value).toBe(2);
    // Deleting the current scene moves to a neighbour; undo brings it back on stage.
    ops.remove(2);
    expect(titles()).toEqual(['Intro', 'Ramp']);
    expect(sceneIndex.value).toBe(1);
    app.commands.run('undo');
    expect(sceneIndex.value).toBe(2);
    expect(app.scene?.title).toBe('Pendulum');
  });

  it('the last scene cannot be deleted; lesson rename is undoable', async () => {
    const { app, ops } = await setup();
    ops.remove(0);
    expect(lesson.value!.scenes).toHaveLength(1);
    ops.renameLesson('Forces');
    expect(lesson.value!.title).toBe('Forces');
    app.commands.run('undo');
    expect(lesson.value!.title).toBe('Untitled lesson');
  });
});

describe('scene navigation (spec 05 §1)', () => {
  it('next / prev (keys, clicker and voice all run them) move scenes and emit scene:change', async () => {
    const { app, ops } = await setup();
    ops.add('blank');
    ops.add('blank');
    ops.goto(0);
    const seen: number[] = [];
    app.bus.on('scene:change', (e) => seen.push(e.index));
    app.commands.run('next');
    app.runText('next scene');
    expect(sceneIndex.value).toBe(2);
    app.commands.run('next'); // already last: stays
    expect(sceneIndex.value).toBe(2);
    app.runText('previous');
    expect(sceneIndex.value).toBe(1);
    expect(seen).toEqual([1, 2, 1]);
  });

  it('steps get first refusal (stepNav hook)', async () => {
    const { app, ops } = await setup();
    ops.add('blank');
    ops.goto(0);
    let consumed = 0;
    app.stepNav = () => consumed++ < 1;
    app.commands.run('next');
    expect(sceneIndex.value).toBe(0);
    app.commands.run('next');
    expect(sceneIndex.value).toBe(1);
  });
});
