import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { swipe, seq, gap } from '../fixtures/hands';
import { setupFlick, FLICK_MAX_MS } from '../../src/app/flickSetup';
import { cloneGestures } from '../../src/input/gestureSettings';

const ms = (v: { x: number; y: number }) => ({ x: (v.x * 60) / 100, y: (v.y * 60) / 100 });

function rig(enabled = true) {
  const r = handRig((a) => setupFlick(a));
  r.app.input!.settings.enabled.flick = enabled;
  r.app.lab.world.engine.gravity.y = 0;
  const ball = r.app.lab.add('ball', { x: 700, y: 450 }, {});
  r.app.lab.release();
  return { ...r, ball };
}

describe('flick → push impulse (T083)', () => {
  it('is off by default', () => {
    expect(cloneGestures().enabled.flick).toBe(false);
  });

  it('a fast point through a ball pushes it in the flick direction (∝ finger speed)', () => {
    const { ball, play, events } = rig();
    // 400 px in 200 ms = 2000 px/s = 20 m/s → Δv = 10 m/s.
    play(seq(gap(100), swipe('point', { x: 500, y: 450 }, { x: 900, y: 450 }, 200)), 0);
    expect(events.some((e) => e.kind === 'flick')).toBe(true);
    const v = ms(ball.bodies[0].velocity);
    expect(v.x).toBeGreaterThan(6);
    expect(v.x).toBeLessThanOrEqual(FLICK_MAX_MS + 0.01);
    expect(Math.abs(v.y)).toBeLessThan(1.5);
  });

  it('upward flick pushes up; a slow point or the setting off does nothing', () => {
    const a = rig();
    a.play(seq(gap(100), swipe('point', { x: 700, y: 650 }, { x: 700, y: 250 }, 200)), 0);
    expect(ms(a.ball.bodies[0].velocity).y).toBeLessThan(-6);
    const b = rig();
    b.play(seq(gap(100), swipe('point', { x: 500, y: 450 }, { x: 900, y: 450 }, 1500)), 0);
    expect(Math.abs(ms(b.ball.bodies[0].velocity).x)).toBeLessThan(0.5);
    const c = rig(false);
    c.play(seq(gap(100), swipe('point', { x: 500, y: 450 }, { x: 900, y: 450 }, 200)), 0);
    expect(Math.abs(ms(c.ball.bodies[0].velocity).x)).toBeLessThan(0.5);
  });
});
