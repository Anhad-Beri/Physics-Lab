import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { store } from '../../src/core/store';
import { registerCoreCommands } from '../../src/app/actions';
import { setupHistory } from '../../src/app/historySetup';
import { setupModes } from '../../src/app/modeSetup';
import { setupGrid } from '../../src/app/gridSetup';
import { setupLessons } from '../../src/app/lessonSetup';
import { setupScenes } from '../../src/app/scenesSetup';
import { setupSteps, stepIndex } from '../../src/app/stepsSetup';
import { LessonStore } from '../../src/lessons/lessonStore';
import { parseScene } from '../../src/lessons/schema';
import { diffStep, startVisibility } from '../../src/lessons/steps';
import { serializeScene } from '../../src/lessons/sceneIO';

let n = 0;
async function setup() {
  store.mode.value = 'edit';
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupHistory(app);
  setupModes(app);
  setupGrid(app);
  const api = setupLessons(app, { store: new LessonStore(`steps-test-${n++}`) });
  setupScenes(app);
  const steps = setupSteps(app);
  await api.ready;
  return { app, steps };
}
const flush = () => Promise.resolve();
const hidden = (app: App) =>
  app.lab.things
    .filter((t) => t.hidden)
    .map((t) => t.type)
    .sort();

describe('step model (spec 05 §3)', () => {
  it('startVisibility: first show → hidden at start, first hide → visible', () => {
    const v = startVisibility([
      { id: '1', label: '', actions: [{ kind: 'show', ids: ['a'] }] },
      { id: '2', label: '', actions: [{ kind: 'hide', ids: ['a', 'b'] }] },
    ]);
    expect([...v.things]).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });

  it('diffStep: visibility, world, caption and tools', () => {
    const a = parseScene({
      id: 's',
      things: [
        { id: 'x', type: 'ball', name: 'Ball', x: 0, y: 0, data: {} },
        { id: 'y', type: 'box', name: 'Box', x: 0, y: 0, data: {}, hidden: true },
      ],
    });
    const b = parseScene({
      ...a,
      things: [
        { ...a.things[0], hidden: true },
        { ...a.things[1], hidden: undefined },
        { id: 'z', type: 'ramp', name: 'Ramp', x: 0, y: 0, data: {} },
      ],
      world: { ...a.world, g: 1.62, gName: 'Moon' },
      caption: { title: 'Moon', text: 'Less gravity' },
      tools: { ...a.tools, grid: true },
    });
    expect(diffStep(a, b)).toEqual([
      { kind: 'show', ids: ['y', 'z'] },
      { kind: 'hide', ids: ['x'] },
      { kind: 'setWorld', g: 1.62, gName: 'Moon' },
      { kind: 'caption', title: 'Moon', text: 'Less gravity' },
      { kind: 'tool', toggles: { grid: true } },
    ]);
    expect(diffStep(a, a)).toEqual([]);
  });
});

describe('step recording and playback', () => {
  it('record 3 steps, finish → scene start; next/prev play them; steps before scenes', async () => {
    const { app, steps } = await setup();
    const ball = app.lab.add('ball', { x: 400, y: 300 }, {});
    await flush();
    steps.startRecording();
    // Step 1: a box appears.
    app.lab.add('box', { x: 700, y: 600 }, {});
    await flush();
    expect(steps.capture('Box')?.actions).toEqual([{ kind: 'show', ids: [app.lab.things[1].id] }]);
    // Step 2: Moon gravity + grid.
    app.setGravity(1.62, 'Moon');
    app.commands.run('grid', { on: true });
    steps.capture('Moon');
    // Step 3: the ball disappears.
    app.commands.run('thingHidden', { id: ball.id, hidden: true });
    steps.capture('Hide ball');
    expect(steps.capture()).toBeNull(); // nothing changed
    steps.finishRecording();

    // Scene start: box hidden (shown by step 1), ball visible, Earth, no grid.
    expect(stepIndex.value).toBe(-1);
    expect(hidden(app)).toEqual(['box']);
    expect(app.lab.world.g).toBeCloseTo(9.81);
    expect(serializeScene(app).tools.grid).toBe(false);
    expect(app.initial!.steps.map((s) => s.label)).toEqual(['Box', 'Moon', 'Hide ball']);

    // Playback: stepping switches Edit → Present.
    app.commands.run('next');
    expect(store.mode.value).toBe('present');
    expect(hidden(app)).toEqual([]);
    app.commands.run('next');
    expect(app.lab.world.g).toBeCloseTo(1.62);
    expect(serializeScene(app).tools.grid).toBe(true);
    app.commands.run('next');
    expect(hidden(app)).toEqual(['ball']);
    expect(stepIndex.value).toBe(2);
    // prev rewinds and re-applies earlier steps.
    app.commands.run('prev');
    expect(stepIndex.value).toBe(1);
    expect(hidden(app)).toEqual([]);
    expect(app.lab.world.g).toBeCloseTo(1.62);
    app.commands.run('prev');
    app.commands.run('prev');
    expect(stepIndex.value).toBe(-1);
    expect(hidden(app)).toEqual(['box']);
    expect(app.lab.world.g).toBeCloseTo(9.81);
    // Reset (R) goes back to the scene start too.
    app.commands.run('next');
    app.commands.run('reset');
    expect(stepIndex.value).toBe(-1);
    expect(hidden(app)).toEqual(['box']);
  });

  it('hidden things are out of the physics world (no fall, no collisions)', async () => {
    const { app } = await setup();
    const box = app.lab.add('box', { x: 700, y: 300 }, {});
    app.lab.release();
    app.commands.run('thingHidden', { id: box.id, hidden: true });
    const y0 = box.bodies[0].position.y;
    for (let i = 0; i < 30; i++) app.simStep();
    expect(box.bodies[0].position.y).toBe(y0);
    app.commands.run('thingHidden', { id: box.id, hidden: false });
    for (let i = 0; i < 30; i++) app.simStep();
    expect(box.bodies[0].position.y).toBeGreaterThan(y0);
  });

  it('release and wait actions; steps persist with the scene', async () => {
    const { app, steps } = await setup();
    const ball = app.lab.add('ball', { x: 400, y: 300 }, {});
    await flush();
    steps.setSteps([{ id: 'a', label: 'Drop', actions: [{ kind: 'release', ids: [ball.id] }] }]);
    ball.frozen = true;
    const released: string[][] = [];
    app.bus.on('release', (e) => released.push(e.ids));
    app.commands.run('next');
    expect(released).toEqual([[ball.id]]);
    expect(serializeScene(app).steps.map((s) => s.label)).toEqual(['Drop']);
  });
});
