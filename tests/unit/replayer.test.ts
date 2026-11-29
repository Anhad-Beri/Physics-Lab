import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { setupReplay } from '../../src/app/replaySetup';
import { registerCoreCommands } from '../../src/app/actions';
import { updateSettings, settings } from '../../src/core/settings';

function setup() {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupReplay(app);
  const ball = app.lab.add('ball', { x: 800, y: 100 }, {});
  for (let i = 0; i < 90; i++) app.simStep();
  return { app, ball, b: ball.bodies[0] };
}

const state = (b: Matter.Body) => ({
  x: b.position.x,
  y: b.position.y,
  a: b.angle,
  vx: b.velocity.x,
  vy: b.velocity.y,
});

describe('instant replay (spec 04 §2)', () => {
  it('plays back earlier positions, then restores the live state exactly', () => {
    const { app, b } = setup();
    const live = state(b);
    const r = app.replayer!;
    expect(r.start(1, 0)).toBe(true);
    expect(app.clock.paused).toBe(true);
    // Start of the replay window: the ball was higher (1 s earlier).
    expect(b.position.y).toBeLessThan(live.y - 50);
    r.update(2000); // 2 s real × 0.25 = 0.5 s of sim
    expect(r.t).toBeCloseTo(r.t0 + 0.5, 5);
    r.stop();
    expect(state(b)).toEqual(live);
    expect(r.active).toBe(false);
  });

  it('finishes after N s / 0.25 and auto-resumes only when the setting is on', () => {
    const { app, b } = setup();
    const live = state(b);
    updateSettings('physics', { autoResumeAfterReplay: true });
    app.commands.run('replay');
    expect(app.replayer!.active).toBe(true);
    const span = app.replayer!.t1 - app.replayer!.t0;
    app.replayer!.update((span / 0.25) * 1000 + 10);
    expect(app.replayer!.active).toBe(false);
    expect(state(b)).toEqual(live);
    expect(app.clock.paused).toBe(false);
    updateSettings('physics', { autoResumeAfterReplay: false });
    expect(settings.value.physics.autoResumeAfterReplay).toBe(false);
  });

  it('nothing to replay → a hint, not a crash', () => {
    const app = new App({ bus: new EventBus(), manual: true });
    registerCoreCommands(app);
    setupReplay(app);
    expect(app.replayer!.start(4, 0)).toBe(false);
  });
});

describe('scrubber + resume from here (spec 04 §2)', () => {
  it('resuming from 2 s ago restores positions within 1 px and the motion continues as before', async () => {
    const { setupHistory } = await import('../../src/app/historySetup');
    const app = new App({ bus: new EventBus(), manual: true });
    registerCoreCommands(app);
    setupHistory(app);
    setupReplay(app);
    const ball = app.lab.add('ball', { x: 200, y: 300 }, { v: { x: 3, y: -4 } });
    const b = ball.bodies[0];
    Matter.Body.setVelocity(b, { x: 5, y: -6 });
    const track: { x: number; y: number }[] = [];
    for (let i = 0; i < 180; i++) {
      app.simStep();
      track.push({ x: b.position.x, y: b.position.y });
    }
    const live = { x: b.position.x, y: b.position.y };
    const buf = app.replay!;
    const t = buf.lastTime - 2;
    app.commands.run('scrubTo', { t });
    expect(app.clock.paused).toBe(true);
    const i = buf.indexAt(t);
    const then = track[i];
    expect(Math.hypot(b.position.x - then.x, b.position.y - then.y)).toBeLessThan(1);
    await Promise.resolve();
    app.commands.run('scrubResume');
    expect(app.clock.paused).toBe(false);
    expect(Math.hypot(b.position.x - then.x, b.position.y - then.y)).toBeLessThan(1);
    expect(app.lab.simTime).toBeCloseTo(buf.lastTime, 5);
    // Velocity restored from neighbours: 30 steps later we are on the original path again.
    for (let k = 0; k < 30; k++) app.simStep();
    const later = track[i + 30];
    expect(Math.hypot(b.position.x - later.x, b.position.y - later.y)).toBeLessThan(2);
    // Undoable: back to where we were before resuming.
    await Promise.resolve();
    app.commands.run('undo');
    expect(
      Math.hypot(
        app.lab.getThing(ball.id)!.bodies[0].position.x - live.x,
        app.lab.getThing(ball.id)!.bodies[0].position.y - live.y,
      ),
    ).toBeLessThan(1);
  });

  it('back to live puts everything back', () => {
    const { app, b } = setup();
    const live = state(b);
    app.commands.run('scrubTo', { t: app.replay!.lastTime - 1 });
    expect(state(b)).not.toEqual(live);
    app.commands.run('scrubCancel');
    expect(state(b)).toEqual(live);
  });
});
