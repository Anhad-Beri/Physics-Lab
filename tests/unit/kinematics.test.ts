import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupVectors, accelOn, componentsOn } from '../../src/app/vectorsSetup';
import { AccelTracker } from '../../src/teaching/kinematics';
import { parse } from '../../src/commands/parser';
import { serializeScene, loadScene } from '../../src/lessons/sceneIO';

function setup() {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  const tr = setupVectors(app);
  return { app, tr };
}

describe('acceleration vectors (spec 04 §4)', () => {
  it('free fall reads a ≈ 9.81 m/s² downward (2%)', () => {
    const { app, tr } = setup();
    const ball = app.lab.add('ball', { x: 300, y: 60 }, {});
    for (let i = 0; i < 30; i++) app.simStep();
    const a = tr.accel(`${ball.id}#0`)!;
    expect(Math.abs(a.ax)).toBeLessThan(0.05);
    expect(Math.abs(a.ay - 9.81) / 9.81).toBeLessThan(0.02);
  });

  it('constant velocity in zero-g reads ~0', () => {
    const { app, tr } = setup();
    app.setGravity(0, 'Zero-g');
    const ball = app.lab.add('ball', { x: 300, y: 300 }, {});
    Matter.Body.setVelocity(ball.bodies[0], { x: 4, y: 0 });
    for (let i = 0; i < 20; i++) app.simStep();
    const a = tr.accel(`${ball.id}#0`)!;
    expect(Math.hypot(a.ax, a.ay)).toBeLessThan(0.01);
  });

  it('needs a full 5-step window and forgets removed bodies', () => {
    const tr = new AccelTracker();
    for (let i = 0; i < 5; i++) tr.push('k', 0, i);
    expect(tr.accel('k')).toBeNull();
    tr.push('k', 0, 5);
    // Δv = 5 px/step over 5 steps → 1 px/step² = 0.6 m/s per (1/60 s) → 36 m/s².
    expect(tr.accel('k')!.ay).toBeCloseTo(36, 6);
    tr.prune(new Set());
    expect(tr.accel('k')).toBeNull();
  });

  it('toggles by command and voice, saved with the scene', () => {
    const { app } = setup();
    expect(parse('show components')[0]).toMatchObject({ kind: 'toggle', what: 'components' });
    app.commands.run('accel', { on: true });
    app.commands.run('components', { on: true });
    const s = serializeScene(app);
    expect(s.tools.accel).toBe(true);
    expect(s.tools.components).toBe(true);
    accelOn.value = false;
    componentsOn.value = false;
    loadScene(app, s);
    expect(accelOn.value).toBe(true);
    expect(componentsOn.value).toBe(true);
    accelOn.value = false;
    componentsOn.value = false;
  });
});

describe('acceleration voice phrases', () => {
  it('"acceleration arrows" is the accel toggle, not velocity vectors', () => {
    expect(parse('show acceleration arrows')[0]).toMatchObject({ kind: 'toggle', what: 'accel', on: true });
    expect(parse('show velocity arrows')[0]).toMatchObject({ kind: 'toggle', what: 'vectors' });
  });
});
