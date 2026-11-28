import { describe, it, expect } from 'vitest';
import { Clock } from '../../src/core/clock';

/** Drive the clock like the frame loop does and count steps. */
function run(clock: Clock, frames: number, frameMs: number): number {
  let n = 0;
  for (let f = 0; f < frames; f++) {
    clock.advance(frameMs);
    while (clock.consumeStep()) n++;
  }
  return n;
}

describe('Clock', () => {
  it('runs 60 steps per real second at 1×', () => {
    const c = new Clock();
    expect(run(c, 60, 1000 / 60)).toBeGreaterThanOrEqual(59);
    expect(run(new Clock(), 600, 1000 / 60)).toBeGreaterThanOrEqual(599);
  });

  it('identical step counts at timeScale 1 vs 0.25 over equal sim time', () => {
    const a = new Clock();
    const b = new Clock();
    b.setTimeScale(0.25);
    const na = run(a, 120, 1000 / 60); // 2 s real = 2 s sim
    const nb = run(b, 480, 1000 / 60); // 8 s real = 2 s sim
    expect(Math.abs(na - nb)).toBeLessThanOrEqual(1);
    expect(a.simTime).toBeCloseTo(na / 60);
    expect(Math.abs(a.simTime - b.simTime)).toBeLessThanOrEqual(1 / 60 + 1e-9);
  });

  it('caps at 4 steps per frame', () => {
    const c = new Clock();
    c.advance(1000);
    let n = 0;
    while (c.consumeStep()) n++;
    expect(n).toBeLessThanOrEqual(4);
  });

  it('pause stops stepping; frame step advances exactly one', () => {
    const c = new Clock();
    c.pause();
    expect(run(c, 60, 16.7)).toBe(0);
    c.frameStep();
    c.advance(16.7);
    let n = 0;
    while (c.consumeStep()) n++;
    expect(n).toBe(1);
    expect(c.steps).toBe(1);
    c.resume();
    expect(run(c, 10, 1000 / 60)).toBeGreaterThanOrEqual(9);
  });

  it('frame step is ignored while running', () => {
    const c = new Clock();
    c.frameStep();
    c.advance(0);
    expect(c.consumeStep()).toBe(false);
  });

  it('cycles slow-mo', () => {
    const c = new Clock();
    expect([c.cycleSlowMo(), c.cycleSlowMo(), c.cycleSlowMo(), c.cycleSlowMo()]).toEqual([0.5, 0.25, 0.1, 1]);
  });

  it('manual tick mode: variable frame times still give fixed steps', () => {
    const c = new Clock();
    const frames = [5, 30, 10, 16.7, 40, 3, 25];
    let total = 0;
    let n = 0;
    for (let i = 0; i < 100; i++) {
      const dt = frames[i % frames.length];
      total += dt;
      c.advance(dt);
      while (c.consumeStep()) n++;
    }
    expect(Math.abs(n - total / (1000 / 60))).toBeLessThanOrEqual(1.01);
  });
});
