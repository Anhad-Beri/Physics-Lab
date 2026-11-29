import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { holdPose, seq, gap } from '../fixtures/hands';
import { setupReplay, replaying } from '../../src/app/replaySetup';

describe('call-me hold → instant replay (T080)', () => {
  it('after some motion, a 🤙 hold starts the replay; a short one does not', () => {
    const { app, play, holds } = handRig((a) => setupReplay(a));
    const ball = app.lab.add('ball', { x: 600, y: 200 }, {});
    app.lab.release();
    for (let i = 0; i < 120; i++) app.tick(1000 / 60); // 2 s of motion to replay
    expect(ball.bodies[0].position.y).toBeGreaterThan(300);
    play(seq(gap(100), holdPose('callMe', { x: 800, y: 450 }, 200)));
    expect(replaying.value).toBe(false);
    play(seq(gap(300), holdPose('callMe', { x: 800, y: 450 }, 600)), 0);
    expect(holds()).toContain('callMe');
    expect(replaying.value).toBe(true);
  });
});
