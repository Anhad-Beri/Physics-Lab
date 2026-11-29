import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { speakerRings, speakerRingSpacing } from '../../src/equipment/speaker';
import { TONE_MAX_GAIN, toneGain } from '../../src/audio/tone';
import { testRc } from '../fixtures/rc';

/** Mean gap between successive rings after running a speaker at f. */
function measuredSpacing(f: number): number {
  const lab = new Lab();
  const t = lab.add('speaker', { x: 400, y: 400 }, { f });
  lab.steps(90);
  const r = speakerRings(t);
  const gaps = r.slice(1).map((x, i) => x - r[i]);
  return gaps.reduce((s, g) => s + g, 0) / gaps.length;
}

describe('speaker (spec 01 §5.6)', () => {
  it('ring spacing changes with frequency: higher pitch → closer rings', () => {
    const low = measuredSpacing(150);
    const mid = measuredSpacing(440);
    const high = measuredSpacing(1500);
    expect(low).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(high);
    // Matches the sound-ring model (to one 1/60 s emission step).
    expect(Math.abs(mid - speakerRingSpacing(440))).toBeLessThan(360 / 60 + 1e-9);
  });

  it('volume is capped; audible is off by default; round-trip', () => {
    expect(toneGain(5)).toBe(TONE_MAX_GAIN);
    expect(toneGain(0.5)).toBeCloseTo(TONE_MAX_GAIN / 2, 10);
    const lab = new Lab();
    const t = lab.add('speaker', { x: 400, y: 400 }, {});
    const def = getDef('speaker')!;
    expect(def.getProp(t, 'audible')).toBe(false);
    def.setProp(t, 'f', 5000, lab);
    expect(def.getProp(t, 'f')).toBe(2000);
    expect(def.readout!(t, testRc())[0]).toMatch(/2000/);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
