import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupStopwatch, stopwatch, watch } from '../../src/app/stopwatchSetup';
import { Stopwatch, contactTime, fmtStopwatch } from '../../src/teaching/stopwatch';
import { setFrozen } from '../../src/equipment/base';
import { GROUND_Y } from '../../src/core/units';
import { parse } from '../../src/commands/parser';
import { serializeScene, loadScene } from '../../src/lessons/sceneIO';

function setup() {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupStopwatch(app);
  watch.reset();
  return app;
}

describe('stopwatch (spec 04 §9)', () => {
  it('manual start / lap / stop / reset on sim time; mm:ss.cc', () => {
    const w = new Stopwatch();
    w.start(1);
    expect(w.lap(1.5)).toBeCloseTo(0.5, 9);
    w.stop(3);
    expect(w.read(10)).toBeCloseTo(2, 9);
    w.start(20);
    expect(w.read(20.25)).toBeCloseTo(2.25, 9);
    w.reset();
    expect(w.read(30)).toBe(0);
    expect(fmtStopwatch(61.237)).toBe('01:01.23');
    expect(fmtStopwatch(0)).toBe('00:00.00');
    expect(contactTime(1, 3, 6)).toBeCloseTo(1 - 0.5 / 60, 9);
  });

  it('auto: a 5 m drop timed from Release to the ground ≈ √(2h/g) ± 2%', () => {
    const app = setup();
    app.commands.run('stopwatch', { action: 'auto', on: true });
    const ball = app.lab.add('ball', { x: 600, y: 300 }, {});
    const b = ball.bodies[0];
    // Bottom of the ball exactly 5 m above the ground.
    const r = (b.bounds.max.y - b.bounds.min.y) / 2;
    setFrozen(ball, true, app.lab.world);
    Matter.Body.setPosition(b, { x: 600, y: GROUND_Y - 500 - r });
    app.select(ball.id);
    app.commands.run('release');
    expect(stopwatch.value.running).toBe(true);
    expect(stopwatch.value.target).toBe(ball.id);
    for (let i = 0; i < 120 && stopwatch.value.running; i++) app.simStep();
    expect(stopwatch.value.running).toBe(false);
    const t = watch.read(app.lab.simTime);
    const expected = Math.sqrt((2 * 5) / 9.81);
    expect(Math.abs(t - expected) / expected).toBeLessThan(0.02);
  });

  it('W toggles (showing it first); voice phrases; saved with the scene', () => {
    const app = setup();
    app.commands.run('stopwatch');
    expect(stopwatch.value).toMatchObject({ visible: true, running: true });
    app.simStep();
    app.commands.run('stopwatch');
    expect(stopwatch.value.running).toBe(false);
    expect(parse('start the stopwatch')[0]).toEqual({
      kind: 'run',
      command: 'stopwatch',
      args: { action: 'start' },
    });
    expect(parse('reset timer')[0]).toMatchObject({ args: { action: 'reset' } });
    expect(parse('lap')[0]).toMatchObject({ args: { action: 'lap' } });
    app.commands.run('stopwatch', { action: 'auto', on: true });
    const s = serializeScene(app);
    expect(s.tools.stopwatch).toEqual({ auto: true });
    app.commands.run('stopwatch', { action: 'hide' });
    loadScene(app, s);
    expect(stopwatch.value).toMatchObject({ visible: true, auto: true, running: false });
    app.commands.run('stopwatch', { action: 'hide' });
  });
});
