import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { holdPose, swipe, seq, gap } from '../fixtures/hands';
import { setupInspect, inspect } from '../../src/app/inspectSetup';
import { setupLaser } from '../../src/app/laserSetup';
import { updateSettings } from '../../src/core/settings';
import type { LaserTrail } from '../../src/drawing/laser';

describe('point hold → inspect; point moving → laser (T081)', () => {
  it('a 600 ms point over a thing opens its inspect card; over empty space nothing', () => {
    inspect.value = null;
    const { app, play } = handRig((a) => setupInspect(a));
    app.lab.world.engine.gravity.y = 0;
    const ball = app.lab.add('ball', { x: 800, y: 450 }, {});
    // The cursor is the index fingertip: put it on the ball.
    play(seq(gap(100), holdPose('point', { x: 1300, y: 300 }, 800)));
    expect(inspect.value).toBeNull();
    play(seq(gap(300), holdPose('point', { x: 800, y: 450 }, 800)), 0);
    expect(inspect.peek()?.thingId).toBe(ball.id);
  });

  it('a moving point leaves a laser trail when "laser on point" is on, not when off', () => {
    let trail: LaserTrail | null = null;
    updateSettings('hands', { laser: true });
    const a = handRig((app) => (trail = setupLaser(app)));
    a.play(swipe('point', { x: 400, y: 400 }, { x: 900, y: 400 }, 400), 0);
    expect(trail!.trailsAt(a.app.now).flatMap((t) => t.points).length).toBeGreaterThan(3);
    expect(a.events.some((e) => e.kind === 'point' && e.moving)).toBe(true);
    updateSettings('hands', { laser: false });
    let trail2: LaserTrail | null = null;
    const b = handRig((app) => (trail2 = setupLaser(app)));
    b.play(swipe('point', { x: 400, y: 400 }, { x: 900, y: 400 }, 400), 0);
    expect(trail2!.trailsAt(b.app.now)).toEqual([]);
    updateSettings('hands', { laser: true });
  });
});
