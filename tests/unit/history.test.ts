import { describe, it, expect, beforeEach } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { registerCoreCommands } from '../../src/app/actions';
import { InputSystem } from '../../src/app/input';
import { setupHistory } from '../../src/app/historySetup';
import { EventBus } from '../../src/core/events';
import { store } from '../../src/core/store';
import { History } from '../../src/lessons/history';
import { getDef } from '../../src/equipment/registry';

const tick = () => new Promise<void>((r) => queueMicrotask(r));

let app: App;
let h: History;
beforeEach(() => {
  app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  app.input = new InputSystem(app);
  h = setupHistory(app);
  store.selectedId.value = null;
});

const types = () => app.lab.things.map((t) => t.type).sort();
const prop = (id: string, k: string) => {
  const t = app.lab.getThing(id)!;
  return getDef(t.type)!.getProp(t, k);
};

describe('undo/redo (ARCHITECTURE §9)', () => {
  it('add → undo removes it → redo brings it back', async () => {
    app.lab.add('ball', { x: 500, y: 400 });
    await tick();
    expect(types()).toEqual(['ball']);
    app.commands.run('undo');
    expect(types()).toEqual([]);
    app.commands.run('redo');
    expect(types()).toEqual(['ball']);
  });

  it('delete → undo restores the object at its position, with its id and selection', async () => {
    const t = app.lab.add('box', { x: 600, y: 300 }, { mass: 7 });
    await tick();
    app.select(t.id);
    app.lab.steps(30); // it falls a bit
    const y = app.lab.position(t).y;
    app.commands.run('delete');
    await tick();
    expect(app.lab.things.length).toBe(0);
    app.commands.run('undo');
    const back = app.lab.getThing(t.id)!;
    expect(back).toBeTruthy();
    expect(app.lab.position(back).y).toBeCloseTo(y, 0);
    expect(prop(t.id, 'mass')).toBe(7);
  });

  it('move (grab) is one entry from grab start to release', async () => {
    const t = app.lab.add('box', { x: 600, y: 500 });
    await tick();
    app.pause();
    const g = app.input!.grab;
    const at = app.lab.position(t);
    g.press({ kind: 'press', hand: 'm', at, source: 'mouse' });
    for (let i = 1; i <= 10; i++)
      g.move({ kind: 'move', hand: 'm', at: { x: at.x + i * 20, y: at.y }, source: 'mouse' });
    g.release({ kind: 'release', hand: 'm', at: { x: at.x + 200, y: at.y }, source: 'mouse' });
    await tick();
    expect(app.lab.position(t).x).toBeGreaterThan(at.x + 150);
    const n = h.size;
    app.commands.run('undo');
    expect(app.lab.position(app.lab.getThing(t.id)!).x).toBeCloseTo(at.x, 0);
    expect(h.size).toBe(n - 1);
  });

  it('property edits; repeated edits of the same prop coalesce', async () => {
    const t = app.lab.add('ball', { x: 500, y: 400 }, { mass: 1 });
    await tick();
    app.setThingProp(t.id, 'mass', 2);
    await tick();
    app.setThingProp(t.id, 'mass', 3);
    await tick();
    app.setThingProp(t.id, 'mass', 5);
    await tick();
    expect(h.labels().filter((l) => l.includes('mass')).length).toBe(1);
    app.commands.run('undo');
    expect(prop(t.id, 'mass')).toBe(1);
  });

  it('world settings: gravity, air, vectors', async () => {
    app.setGravity(1.62, 'Moon');
    await tick();
    app.setAir(true);
    await tick();
    app.setVectors(true);
    await tick();
    app.commands.run('undo');
    expect(store.vectors.value).toBe(false);
    app.commands.run('undo');
    expect(store.air.value).toBe(false);
    app.commands.run('undo');
    expect(store.gName.value).toBe('Earth');
    expect(app.lab.world.g).toBeCloseTo(9.81);
    // Setting the same value doesn't add an entry.
    const n = h.size;
    app.setAir(false);
    expect(h.size).toBe(n);
  });

  it('a multi-step command (preset load: clear + many adds) is one entry', async () => {
    app.lab.add('ball', { x: 300, y: 300 });
    await tick();
    const n = h.size;
    app.runText('free fall');
    await tick();
    expect(h.size).toBe(n + 1);
    app.commands.run('undo');
    expect(types()).toEqual(['ball']);
  });

  it('a new mutation clears redo; history keeps at most 100 entries', async () => {
    app.lab.add('ball', { x: 300, y: 300 });
    await tick();
    app.commands.run('undo');
    expect(h.canRedo).toBe(true);
    app.lab.add('box', { x: 300, y: 300 });
    await tick();
    expect(h.canRedo).toBe(false);
    for (let i = 0; i < 120; i++) {
      app.lab.add('ball', { x: 100 + i, y: 100 });
      await tick();
    }
    expect(h.size).toBe(100);
  });

  it('store flags follow; undo with empty history is a no-op', () => {
    expect(store.canUndo.value).toBe(false);
    app.commands.run('undo');
    expect(app.lab.things.length).toBe(0);
  });
});

describe('history groups (eraser sweeps)', () => {
  it('folds every mutation between beginGroup and endGroup into one entry', async () => {
    let state = 0;
    const h = new History({
      snapshot: () => ({ n: state }) as never,
      restore: (s) => (state = (s as unknown as { n: number }).n),
      now: () => 0,
    });
    h.beginGroup();
    for (let i = 0; i < 5; i++) {
      h.before('erase');
      state++;
      await Promise.resolve();
    }
    h.endGroup();
    expect(h.size).toBe(1);
    h.undo();
    expect(state).toBe(0);
    // An empty group records nothing.
    h.beginGroup();
    h.endGroup();
    expect(h.size).toBe(0);
  });
});
