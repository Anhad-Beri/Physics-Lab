import { describe, it, expect, beforeEach } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { registerCoreCommands } from '../../src/app/actions';
import { EventBus } from '../../src/core/events';
import { store } from '../../src/core/store';

let app: App;
beforeEach(() => {
  app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
});
const frames = (n: number) => {
  for (let i = 0; i < n; i++) app.tick(1000 / 60);
};

describe('time controls (spec 04 §1)', () => {
  it('1 real second at 1× = 1 s of sim time; at 0.25× = 0.25 s, same step size', () => {
    const t0 = app.lab.simTime;
    frames(60);
    expect(app.lab.simTime - t0).toBeCloseTo(1, 5);
    app.commands.run('slowmo'); // 0.5
    app.commands.run('slowmo'); // 0.25
    expect(store.timeScale.value).toBe(0.25);
    const t1 = app.lab.simTime;
    const s1 = app.lab.world.stepCount;
    frames(60);
    expect(app.lab.simTime - t1).toBeCloseTo(0.25, 5);
    expect(app.lab.world.stepCount - s1).toBe(15);
  });

  it('slow-mo cycles 1 → 0.5 → 0.25 → 0.1 → 1 and shows a recorded badge', () => {
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      app.commands.run('slowmo');
      seen.push(store.timeScale.value);
    }
    expect(seen).toEqual([0.5, 0.25, 0.1, 1]);
    app.commands.run('slowmo');
    expect(app.buildFrame().badges).toContain('🐢 0.5×');
  });

  it('pause stops sim time, shows ⏸ PAUSED; frame step advances exactly 1/60 s with a flash', () => {
    app.commands.run('pause');
    expect(store.paused.value).toBe(true);
    const t0 = app.lab.simTime;
    frames(30);
    expect(app.lab.simTime).toBe(t0);
    expect(app.buildFrame().badges).toContain('⏸ PAUSED');
    app.commands.run('frameStep');
    frames(5);
    expect(app.lab.simTime - t0).toBeCloseTo(1 / 60, 9);
    expect(app.buildFrame().flash?.text).toBe('+1/60 s');
    app.commands.run('pause');
    expect(store.paused.value).toBe(false);
  });

  it('frame step does nothing while running', () => {
    const s = app.lab.world.stepCount;
    app.commands.run('frameStep');
    expect(app.lab.world.stepCount).toBe(s);
  });
});
