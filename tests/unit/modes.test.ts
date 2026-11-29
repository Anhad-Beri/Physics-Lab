import { describe, it, expect, beforeEach } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { registerCoreCommands } from '../../src/app/actions';
import { InputSystem } from '../../src/app/input';
import { setupHistory } from '../../src/app/historySetup';
import { setupModes } from '../../src/app/modeSetup';
import { EventBus } from '../../src/core/events';
import { store } from '../../src/core/store';
import { mainBody } from '../../src/equipment/base';

const tick = () => new Promise<void>((r) => queueMicrotask(r));
let app: App;
beforeEach(() => {
  store.mode.value = 'edit';
  store.recorder.value = 'idle';
  app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  app.input = new InputSystem(app);
  setupHistory(app);
  setupModes(app);
});

const pos = (id: string) => {
  const b = mainBody(app.lab.getThing(id)!)!;
  return { x: b.position.x, y: b.position.y, a: b.angle };
};

describe('reset scene + edit/present (spec 05 §1–2)', () => {
  it('after throwing objects in Present mode, reset restores the exact initial positions', async () => {
    const a = app.lab.add('ball', { x: 400, y: 300 }, { frozen: true }).id;
    await tick();
    const b = app.lab.add('box', { x: 900, y: 500 }).id;
    await tick();
    const p0 = { a: pos(a), b: pos(b) };
    app.commands.run('mode');
    expect(store.mode.value).toBe('present');
    app.lab.release();
    Matter.Body.setVelocity(mainBody(app.lab.getThing(a)!)!, { x: 20, y: -15 });
    Matter.Body.setVelocity(mainBody(app.lab.getThing(b)!)!, { x: -12, y: -20 });
    app.lab.steps(120);
    expect(pos(a).x).not.toBeCloseTo(p0.a.x, 0);
    app.commands.run('reset');
    expect(pos(a)).toEqual(p0.a);
    expect(pos(b)).toEqual(p0.b);
    expect(app.lab.getThing(a)!.frozen).toBe(true);
    // Reset is undoable.
    app.commands.run('undo');
    expect(pos(a).x).not.toBeCloseTo(p0.a.x, 0);
  });

  it('edit mode: changes update the setup; present mode: they do not', async () => {
    const a = app.lab.add('ball', { x: 400, y: 300 }, { frozen: true }).id;
    await tick();
    app.setThingProp(a, 'mass', 5);
    await tick();
    app.setMode('present');
    app.setThingProp(a, 'mass', 9);
    await tick();
    app.lab.add('box', { x: 800, y: 300 });
    await tick();
    app.commands.run('reset');
    expect(app.lab.things.length).toBe(1);
    const t = app.lab.things[0];
    expect(app.lab.def(t).getProp(t, 'mass')).toBe(5);
  });

  it('edit-mode paused move saves the new position as the setup', async () => {
    const a = app.lab.add('box', { x: 400, y: 500 }).id;
    await tick();
    app.pause();
    const g = app.input!.grab;
    const at = pos(a);
    g.press({ kind: 'press', hand: 'm', at, source: 'mouse' });
    g.move({ kind: 'move', hand: 'm', at: { x: at.x + 300, y: at.y }, source: 'mouse' });
    g.release({ kind: 'release', hand: 'm', at: { x: at.x + 300, y: at.y }, source: 'mouse' });
    await tick();
    app.resume();
    app.lab.steps(60);
    app.commands.run('reset');
    expect(pos(a).x).toBeCloseTo(at.x + 300, 0);
  });

  it('starting a recording switches to Present', async () => {
    store.recorder.value = 'recording';
    await tick();
    expect(store.mode.value).toBe('present');
  });
});
