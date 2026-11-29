import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { holdPose, seq, gap } from '../fixtures/hands';

describe('fist hold → toggle pause (T077)', () => {
  it('a 0.5 s fist pauses; holding on does not toggle again; a second fist resumes', () => {
    const { app, play, holds } = handRig();
    expect(app.clock.paused).toBe(false);
    play(holdPose('fist', { x: 800, y: 450 }, 500));
    expect(holds()).toEqual(['fist']);
    expect(app.clock.paused).toBe(true);
    play(holdPose('fist', { x: 800, y: 450 }, 1800));
    // A new hold after the neutral gap resumes (once).
    expect(holds()).toEqual(['fist', 'fist']);
    expect(app.clock.paused).toBe(false);
  });

  it('a brief fist (< 400 ms) does nothing; disabled fist does nothing', () => {
    const a = handRig();
    a.play(holdPose('fist', { x: 800, y: 450 }, 250));
    expect(a.app.clock.paused).toBe(false);
    const b = handRig();
    b.app.input!.settings.enabled.fist = false;
    b.play(seq(gap(100), holdPose('fist', { x: 800, y: 450 }, 900)));
    expect(b.app.clock.paused).toBe(false);
  });
});
