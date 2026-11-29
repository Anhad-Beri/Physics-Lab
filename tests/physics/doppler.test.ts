import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { dopplerF, dopplerState, machAngle, observers, type DopplerData } from '../../src/equipment/doppler';
import { slinkySpeed, slinkyState, SLINKY_N } from '../../src/equipment/slinky';
import { testRc } from '../fixtures/rc';

describe('Doppler (spec 01 §5.6)', () => {
  it("f' = f·v/(v ∓ v_s)", () => {
    expect(dopplerF(440, 340, 34, true)).toBeCloseTo(488.89, 2);
    expect(dopplerF(440, 340, 34, false)).toBeCloseTo(400, 6);
    expect(dopplerF(2, 2, 0, true)).toBe(2);
    expect(dopplerF(2, 2, 2, true)).toBeNull();
    expect(dopplerF(2, 2, 3, true)).toBeNull();
    expect(machAngle(2, 1)).toBeNull();
    expect(machAngle(1, 2)).toBeCloseTo(Math.PI / 6, 10);
  });

  it("the simulated fronts reach the observers at f' (measured)", () => {
    const lab = new Lab();
    const t = lab.add('doppler', { x: 800, y: 450 }, { f: 2, v: 2, mach: 0.5 });
    const d = t.data as DopplerData;
    const r = dopplerState(t);
    const obs = observers(d);
    // Arrival time of each front at an observer: t0 + |x_obs − x_emit| / v.
    lab.steps(60 * 8);
    const arrivals = (xo: number) =>
      r.fronts
        .map((q) => q.t0 + Math.abs(xo - q.x) / d.v)
        .filter((ta) => ta > 1 && ta < r.t)
        .sort((a, b) => a - b);
    const freq = (ts: number[]) => (ts.length - 1) / (ts[ts.length - 1] - ts[0]);
    expect(freq(arrivals(obs.ahead))).toBeCloseTo(dopplerF(2, 2, 1, true)!, 1);
    expect(freq(arrivals(obs.behind))).toBeCloseTo(dopplerF(2, 2, 1, false)!, 1);
    const lines = getDef('doppler')!.readout!(t, testRc());
    expect(lines[1]).toMatch(/4\.00 Hz/);
    expect(lines[2]).toMatch(/1\.33 Hz/);
  });

  it('supersonic: readout says shock; round-trip', () => {
    const lab = new Lab();
    const t = lab.add('doppler', { x: 800, y: 450 }, { mach: 1.3 });
    lab.steps(30);
    expect(getDef('doppler')!.readout!(t, testRc())[1]).toMatch(/shock/);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});

describe('slinky (spec 01 §5.6)', () => {
  it('a push at the end travels at v = a·√(k/m)', () => {
    const lab = new Lab();
    const t = lab.add('slinky', { x: 800, y: 400 }, { L: 8, k: 20 });
    const def = getDef('slinky')!;
    const s = slinkyState(t);
    // Hold the end pushed in by 20 cm.
    def.onGrabStart!(t, 'end', { x: 0, y: 0 }, lab);
    const o = (t.data as { origin: { x: number } }).origin.x;
    def.moveTo!(t, { x: o + 20, y: 400 }, 'end');
    const v = slinkySpeed(8, 20);
    // Time for the front to reach the middle mass (index 20, 20·a m away).
    const a = 8 / (SLINKY_N - 1);
    const tMid = (20 * a) / v;
    lab.steps(Math.round(tMid * 0.5 * 60));
    expect(Math.abs(s.u[20])).toBeLessThan(0.02);
    lab.steps(Math.round(tMid * 0.8 * 60));
    expect(s.u[20]).toBeGreaterThan(0.05);
    def.onGrabEnd!(t, 'end', lab);
    expect(s.held).toBeNull();
  });

  it('driver: readout λ = v/f; round-trip', () => {
    const lab = new Lab();
    const t = lab.add('slinky', { x: 800, y: 400 }, { driver: true, f: 1 });
    lab.steps(120);
    const lines = getDef('slinky')!.readout!(t, testRc());
    expect(lines[1]).toMatch(/λ = v\/f/);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
