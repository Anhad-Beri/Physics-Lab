import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupGrid, gridOn, origin, DEFAULT_ORIGIN } from '../../src/app/gridSetup';
import { readoutFor, relativePosition } from '../../src/equipment/readoutFor';
import { sampleThing } from '../../src/teaching/graphs';
import { parse } from '../../src/commands/parser';
import { serializeScene, loadScene } from '../../src/lessons/sceneIO';

function setup() {
  gridOn.value = false;
  origin.value = { ...DEFAULT_ORIGIN };
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupGrid(app);
  return app;
}

describe('grid / axes (spec 04 §9)', () => {
  it('relative position: x right, y up, in metres', () => {
    expect(relativePosition({ x: 350, y: 660 }, { x: 100, y: 860 })).toEqual({ x: 2.5, y: 2 });
  });

  it('readouts gain a position line relative to the origin, which follows the origin', () => {
    const app = setup();
    const ball = app.lab.add('ball', { x: 600, y: 460 }, {});
    const pos = () => readoutFor(ball, app.renderCtx()).find((l) => l.startsWith('(x, y)'));
    expect(pos()).toBeUndefined();
    app.commands.run('grid', { on: true });
    const p = ball.bodies[0].position;
    expect(pos()).toBe(
      `(x, y) = (${app.renderCtx().fmt((p.x - 100) / 100)}, ${app.renderCtx().fmt((860 - p.y) / 100)}) m`,
    );
    app.commands.run('axesOrigin', { x: p.x, y: p.y });
    expect(pos()).toMatch(/^\(x, y\) = \(0(\.0+)?, 0(\.0+)?\) m$/);
    // Graph x / y read from the origin too.
    expect(sampleThing(ball, 'x', { world: app.lab.world, origin: app.axesOrigin })![0]).toBeCloseTo(0, 9);
    app.commands.run('grid', { on: false });
    expect(app.axesOrigin).toBeNull();
    expect(sampleThing(ball, 'x', { world: app.lab.world, origin: app.axesOrigin })![0]).toBeCloseTo(
      p.x / 100,
      9,
    );
  });

  it('voice toggle; grid + origin saved with the scene; undo restores the origin', () => {
    const app = setup();
    expect(parse('grid on')[0]).toMatchObject({ kind: 'toggle', what: 'grid', on: true });
    app.commands.run('grid', { on: true });
    app.commands.run('axesOrigin', { x: 400, y: 500 });
    const s = serializeScene(app);
    expect(s.tools.grid).toBe(true);
    expect(s.tools.origin).toEqual({ x: 400, y: 500 });
    gridOn.value = false;
    origin.value = { ...DEFAULT_ORIGIN };
    loadScene(app, s);
    expect(gridOn.value).toBe(true);
    expect(origin.value).toEqual({ x: 400, y: 500 });
    gridOn.value = false;
  });
});
