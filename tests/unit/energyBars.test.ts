import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupEnergy, energyBars, energyNow } from '../../src/app/energySetup';
import { EnergyLedger } from '../../src/teaching/energyBars';
import { serializeScene, loadScene } from '../../src/lessons/sceneIO';

function setup() {
  energyBars.value = null;
  energyNow.value = null;
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupEnergy(app);
  return app;
}

describe('energy bars widget (spec 04 §7)', () => {
  it('command toggles bars for the selection or the whole scene; the budget updates each step', () => {
    const app = setup();
    const ball = app.lab.add('ball', { x: 300, y: 300 }, {});
    app.select(ball.id);
    app.commands.run('energy');
    expect(energyBars.value).toEqual({ thingId: ball.id, pinned: false });
    for (let i = 0; i < 20; i++) app.simStep();
    const e = energyNow.value!;
    expect(e.KE).toBeGreaterThan(0);
    expect(e.thermal).toBeCloseTo(0, 3);
    expect(e.total).toBeCloseTo(e.KE + e.PEg + e.PEs + e.thermal, 9);
    app.commands.run('energy');
    expect(energyBars.value).toBeNull();
    app.commands.run('energy', { scene: true, on: true });
    expect(energyBars.value!.thingId).toBeNull();
    app.commands.run('energyPin');
    expect(energyBars.value!.pinned).toBe(true);
  });

  it('saved with the scene', () => {
    const app = setup();
    const ball = app.lab.add('ball', { x: 300, y: 300 }, {});
    app.commands.run('energy', { thingId: ball.id });
    const s = serializeScene(app);
    energyBars.value = null;
    loadScene(app, s);
    expect(energyBars.value).toEqual({ thingId: ball.id, pinned: false });
    energyBars.value = null;
  });

  it('ledger: thermal is never negative, E_initial follows while setting up or when energy is added', () => {
    const l = new EnergyLedger();
    expect(l.update({ KE: 0, PEg: 10, PEs: 0 }, false).thermal).toBe(0);
    expect(l.update({ KE: 2, PEg: 6, PEs: 0 }, false).thermal).toBeCloseTo(2, 9);
    expect(l.update({ KE: 5, PEg: 10, PEs: 0 }, false).thermal).toBe(0); // energy added → new baseline 15
    expect(l.update({ KE: 0, PEg: 3, PEs: 0 }, true).thermal).toBe(0); // held: follows
    expect(l.update({ KE: 0, PEg: 2, PEs: 0 }, false).thermal).toBeCloseTo(1, 9);
  });
});
