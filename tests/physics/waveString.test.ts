import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { displacement, harmonic, resonance, STRING_POINTS } from '../../src/equipment/waveString';
import { testRc } from '../fixtures/rc';

/** Steady-state peak amplitude (m) and its shape after driving at f for `s` seconds. */
function drive(f: number, s = 40) {
  const lab = new Lab();
  const t = lab.add('string', { x: 800, y: 400 }, { f, v: 6, L: 6 });
  lab.steps(Math.round(s * 60));
  // Envelope over one more driver period.
  const env = new Float64Array(STRING_POINTS);
  for (let k = 0; k < Math.ceil(60 / f); k++) {
    lab.steps(1);
    const y = displacement(t);
    for (let i = 0; i < STRING_POINTS; i++) env[i] = Math.max(env[i], Math.abs(y[i]));
  }
  return { t, env, peak: Math.max(...env) };
}

describe('standing-wave string (spec 01 §5.6)', () => {
  it('harmonics f_n = n·v/2L; resonance within 2%', () => {
    expect(harmonic(1, 6, 6)).toBeCloseTo(0.5, 10);
    expect(harmonic(3, 6, 6)).toBeCloseTo(1.5, 10);
    expect(resonance(1.5, 6, 6)).toBe(3);
    expect(resonance(1.52, 6, 6)).toBe(3);
    expect(resonance(1.55, 6, 6)).toBeNull();
    expect(resonance(1.25, 6, 6)).toBeNull();
  });

  it('resonance test: driving at f₃ builds a big n = 3 standing wave; off-resonance stays small', () => {
    const on = drive(1.5);
    const off = drive(1.25);
    expect(on.peak).toBeGreaterThan(off.peak * 5);
    // n = 3: nodes near L/3 and 2L/3, antinodes near L/6, L/2, 5L/6.
    const at = (x: number) => on.env[Math.round(x * (STRING_POINTS - 1))];
    for (const x of [1 / 6, 1 / 2, 5 / 6]) expect(at(x)).toBeGreaterThan(on.peak * 0.8);
    for (const x of [1 / 3, 2 / 3]) expect(at(x)).toBeLessThan(on.peak * 0.15);
    const lines = getDef('string')!.readout!(on.t, testRc());
    expect(lines[2]).toMatch(/resonance! n = 3/);
    expect(getDef('string')!.readout!(off.t, testRc())[2]).not.toMatch(/resonance/);
  });

  it('fundamental: one antinode in the middle; amplitude stays bounded (damping)', () => {
    const r = drive(0.5, 60);
    const mid = r.env[Math.round((STRING_POINTS - 1) / 2)];
    expect(mid).toBeGreaterThan(r.peak * 0.9);
    expect(r.peak).toBeLessThan(2);
  });

  it('next-harmonic action and round-trip', () => {
    const lab = new Lab();
    const t = lab.add('string', { x: 800, y: 400 }, { f: 0.7 });
    const def = getDef('string')!;
    def.setProp(t, 'nextHarmonic', true, lab);
    expect(def.getProp(t, 'f')).toBeCloseTo(1, 6);
    def.setProp(t, 'nextHarmonic', true, lab);
    expect(def.getProp(t, 'f')).toBeCloseTo(1.5, 6);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
