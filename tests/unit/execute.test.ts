import { describe, it, expect, beforeEach } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { registerCoreCommands } from '../../src/app/actions';
import { store } from '../../src/core/store';
import { EventBus } from '../../src/core/events';
import { experimentRegistry } from '../../src/app/menuSetup';
import { getDef } from '../../src/equipment/registry';
import { parse } from '../../src/commands/parser';

let app: App;
let toasts: string[];

beforeEach(() => {
  const bus = new EventBus();
  app = new App({ bus, manual: true });
  registerCoreCommands(app);
  toasts = [];
  bus.on('toast', (e) => toasts.push(e.text));
  store.selectedId.value = null;
});

const prop = (id: string, key: string) => {
  const t = app.lab.getThing(id)!;
  return getDef(t.type)!.getProp(t, key);
};

describe('command executor', () => {
  it('adds counted things with units at free spots and selects the last', () => {
    expect(app.runText('add 3 2kg boxes')).toBe(true);
    const boxes = app.lab.things.filter((t) => t.type === 'box');
    expect(boxes.length).toBe(3);
    expect(boxes.every((b) => prop(b.id, 'mass') === 2)).toBe(true);
    const xs = boxes.map((b) => Math.round(app.lab.position(b).x));
    expect(new Set(xs).size).toBe(3);
    expect(store.selectedId.value).toBe(boxes[2].id);
  });

  it('pendulum length in metres and ramp angle', () => {
    app.runText('add a 1.5 m pendulum');
    const p = app.lab.things.find((t) => t.type === 'pendulum')!;
    expect(Number(prop(p.id, 'length'))).toBeCloseTo(1.5, 2);
    app.runText('add a 30° ramp');
    const r = app.lab.things.find((t) => t.type === 'ramp')!;
    expect(Number(prop(r.id, 'angle'))).toBe(30);
  });

  it('gravity, air, vectors, slow motion, pause', () => {
    app.runText('gravity moon');
    expect(store.g.value).toBeCloseTo(1.62);
    app.runText('air on');
    expect(store.air.value).toBe(true);
    app.runText('toggle vectors');
    expect(store.vectors.value).toBe(true);
    app.runText('slow motion 0.5');
    expect(app.clock.timeScale).toBe(0.5);
    app.runText('pause');
    expect(app.clock.paused).toBe(true);
  });

  it('several clauses in one line', () => {
    app.runText('gravity mars and add a ball and a box');
    expect(store.gName.value).toBe('Mars');
    expect(app.lab.things.map((t) => t.type).sort()).toEqual(['ball', 'box']);
  });

  it('unknown nouns become custom blocks', () => {
    app.runText('add a 1200 kg car');
    const c = app.lab.things.find((t) => t.type === 'custom')!;
    expect(c.name).toBe('Car');
    expect(prop(c.id, 'mass')).toBe(1200);
    expect(toasts.at(-1)).toMatch(/No "car" model yet/);
  });

  it('set / material act on the selection', () => {
    app.runText('add a ball');
    app.runText('mass 4 kg');
    app.runText('material steel');
    const b = app.lab.things[0];
    expect(prop(b.id, 'mass')).toBe(4);
    expect(prop(b.id, 'material')).toBe('steel');
    app.select(null);
    expect(app.runText('mass 2')).toBe(false);
    expect(toasts.at(-1)).toMatch(/Select something/);
  });

  it('presets come from the experiment registry', () => {
    let ran = 0;
    experimentRegistry.push({
      id: 'zz',
      icon: '🧪',
      label: 'Zebra drop',
      names: ['zebra'],
      run: () => ran++,
    });
    try {
      expect(app.runText('zebra drop experiment')).toBe(true);
      expect(ran).toBe(1);
    } finally {
      experimentRegistry.pop();
    }
  });

  it('missing features say so instead of failing silently', () => {
    expect(app.runText('trails on')).toBe(false);
    expect(toasts.at(-1)).toMatch(/isn't available yet/);
    expect(app.runText('why is the sky blue on a tuesday afternoon')).toBe(false);
    expect(toasts.at(-1)).toMatch(/I don't know/);
  });

  it('clear empties the scene', () => {
    app.runText('add 3 balls');
    app.runText('clear');
    expect(app.lab.things.length).toBe(0);
  });
});

describe('select command (keyboard-only flow)', () => {
  it('parses select variants', () => {
    expect(parse('select box', { presets: [] })).toEqual([{ kind: 'select', query: 'box' }]);
    expect(parse('select the next one', { presets: [] })).toEqual([{ kind: 'select', query: 'next one' }]);
    expect(parse('deselect', { presets: [] })).toEqual([{ kind: 'select', query: 'none' }]);
  });
});

describe('select executes', () => {
  it('select box picks a box; repeating cycles; select next cycles all; deselect', () => {
    const a = new App({ bus: new EventBus(), manual: true });
    registerCoreCommands(a);
    const b1 = a.lab.add('box', { x: 300, y: 300 });
    const ball = a.lab.add('ball', { x: 600, y: 300 });
    const b2 = a.lab.add('box', { x: 900, y: 300 });
    a.runText('select box');
    expect(store.selectedId.value).toBe(b1.id);
    a.runText('select box');
    expect(store.selectedId.value).toBe(b2.id);
    a.runText('select next');
    expect(store.selectedId.value).toBe(b1.id);
    a.runText('select ball');
    expect(store.selectedId.value).toBe(ball.id);
    a.runText('mass 5 kg');
    expect(getDef('ball')!.getProp(ball, 'mass')).toBe(5);
    a.runText('deselect');
    expect(store.selectedId.value).toBeNull();
  });
});
