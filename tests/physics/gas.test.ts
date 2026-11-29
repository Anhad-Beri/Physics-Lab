import { describe, it, expect, afterEach } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { gasOf, pressureOf, setGasMaxParticles } from '../../src/equipment/gasBox';
import { idealPressure, makeGas, measuredPressure, stepGas, temperatureOf } from '../../src/physics/gas';
import { perfCaps } from '../../src/core/perfMonitor';
import { testRc } from '../fixtures/rc';

afterEach(() => setGasMaxParticles(300));

/** Average pressure over `s` seconds after a 1 s settle. */
function pressure(lab: Lab, t: ReturnType<Lab['add']>, s = 8): number {
  lab.steps(60);
  const g = gasOf(t).g;
  g.impulse = 0;
  g.time = 0;
  lab.steps(Math.round(s * 60));
  return measuredPressure(g);
}

describe('gas box (spec 01 §5.8)', () => {
  it('collisions conserve energy; measured pressure matches the ideal-gas value', () => {
    const g = makeGas(150, 480, 360, 300, 3);
    const T0 = temperatureOf(g);
    for (let k = 0; k < 600; k++) stepGas(g, 1 / 60);
    expect(temperatureOf(g)).toBeCloseTo(T0, 6);
    expect(T0).toBeCloseTo(300, 6);
    expect(measuredPressure(g) / idealPressure(g)).toBeGreaterThan(0.9);
    expect(measuredPressure(g) / idealPressure(g)).toBeLessThan(1.2);
  });

  it('pressure rises ≈ 2× (± 15%) when the volume halves', () => {
    const lab = new Lab();
    const t = lab.add('gasBox', { x: 600, y: 450 }, { n: 200 });
    const p1 = pressure(lab, t);
    getDef('gasBox')!.setProp(t, 'vol', 0.5, lab);
    const p2 = pressure(lab, t);
    expect(p2 / p1).toBeGreaterThan(1.7);
    expect(p2 / p1).toBeLessThan(2.3);
    // Isothermal: the slider keeps T.
    expect(temperatureOf(gasOf(t).g)).toBeCloseTo(300, 3);
  });

  it('pressure ∝ temperature at fixed volume', () => {
    const lab = new Lab();
    const t = lab.add('gasBox', { x: 600, y: 450 }, {});
    const p1 = pressure(lab, t);
    getDef('gasBox')!.setProp(t, 'T', 600, lab);
    const p2 = pressure(lab, t);
    expect(p2 / p1).toBeGreaterThan(1.75);
    expect(p2 / p1).toBeLessThan(2.25);
  });

  it('dragging the lid down compresses adiabatically (the gas warms)', () => {
    const lab = new Lab();
    const t = lab.add('gasBox', { x: 600, y: 450 }, {});
    const def = getDef('gasBox')!;
    lab.steps(30);
    const lid = def.partAt!(t, 'lid');
    def.moveTo!(t, { x: lid.x, y: lid.y + 150 }, 'lid');
    lab.steps(90);
    def.onGrabEnd!(t, 'lid', lab);
    expect(def.getProp(t, 'vol')).toBeLessThan(0.65);
    expect(temperatureOf(gasOf(t).g)).toBeGreaterThan(310);
  });

  it('readout shows T, V, P, PV/T; performance mode caps particles; round-trip', () => {
    const lab = new Lab();
    const t = lab.add('gasBox', { x: 600, y: 450 }, {});
    lab.steps(150);
    expect(pressureOf(t)).toBeGreaterThan(0);
    const lines = getDef('gasBox')!.readout!(t, testRc());
    expect(lines[0]).toMatch(/T = .*V = .*P = .*kPa/);
    expect(lines[1]).toMatch(/PV\/T/);
    setGasMaxParticles(perfCaps(true).gasParticles);
    getDef('gasBox')!.setProp(t, 'n', 300, lab);
    expect(gasOf(t).g.n).toBe(120);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
