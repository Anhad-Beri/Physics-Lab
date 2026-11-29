import { describe, it, expect } from 'vitest';
import { ReplayBuffer, MAX_BODIES } from '../../src/teaching/replay';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { setupReplay } from '../../src/app/replaySetup';

const bodies = (n: number, t: number, prefix = 'b') =>
  Array.from({ length: n }, (_, i) => ({
    key: `${prefix}${i}`,
    x: i * 10 + t * 100,
    y: 500 - 0.5 * 981 * t * t,
    angle: t,
  }));

describe('replay ring buffer (spec 04 §2)', () => {
  it('holds the last 10 s at 60 Hz and overwrites the oldest', () => {
    const r = new ReplayBuffer();
    expect(r.capacity).toBe(600);
    for (let f = 0; f < 900; f++) r.record(f / 60, bodies(3, f / 60));
    expect(r.size).toBe(600);
    expect(r.firstTime).toBeCloseTo(300 / 60);
    expect(r.lastTime).toBeCloseTo(899 / 60);
  });

  it('memory stays under 20 MB with the maximum body count, and does not grow', () => {
    const r = new ReplayBuffer();
    const m0 = r.memoryBytes();
    expect(m0).toBeLessThan(20 * 1024 * 1024);
    for (let f = 0; f < 1500; f++)
      r.record(f / 60, bodies(MAX_BODIES + 50, f / 60, `g${Math.floor(f / 100)}_`));
    // Churned body keys are compacted: growth stays tiny compared with the fixed arrays.
    expect(r.memoryBytes()).toBeLessThan(20 * 1024 * 1024);
    expect(r.memoryBytes() - m0).toBeLessThan(1024 * 1024);
    expect(r.frame(r.size - 1).bodies.length).toBe(MAX_BODIES);
  });

  it('samples are correct: positions, nearest-time lookup, velocities from neighbours', () => {
    const r = new ReplayBuffer();
    for (let f = 0; f < 120; f++) r.record(f / 60, bodies(2, f / 60));
    const i = r.indexAt(1.0);
    expect(r.timeAt(i)).toBeCloseTo(1.0);
    const s = r.sample(i, 'b1')!;
    expect(s.x).toBeCloseTo(10 + 100, 3);
    expect(s.y).toBeCloseTo(500 - 0.5 * 981, 1);
    const v = r.velocity(i, 'b1')!;
    expect(v.vx).toBeCloseTo(100, 1);
    // dy/dt = −981 t at t = 1 (central difference is exact for a parabola)
    expect(v.vy).toBeCloseTo(-981, 0);
    expect(r.sample(i, 'nope')).toBeNull();
    expect(r.path('b0', 0, 9)).toHaveLength(10);
  });

  it('bodies that come and go are only in their frames; truncate drops the future', () => {
    const r = new ReplayBuffer();
    for (let f = 0; f < 60; f++) r.record(f / 60, f < 30 ? bodies(2, f / 60) : bodies(1, f / 60));
    expect(r.sample(10, 'b1')).not.toBeNull();
    expect(r.sample(40, 'b1')).toBeNull();
    r.truncateAfter(0.5);
    expect(r.lastTime).toBeCloseTo(0.5);
    expect(r.size).toBe(31);
    r.clear();
    expect(r.size).toBe(0);
  });
});

describe('app replay recording', () => {
  it('records dynamic bodies each step and matches the live positions', () => {
    const app = new App({ bus: new EventBus(), manual: true });
    const buf = setupReplay(app);
    const ball = app.lab.add('ball', { x: 800, y: 200 }, {});
    app.lab.add('platform', { x: 800, y: 700 }, {});
    for (let i = 0; i < 30; i++) app.simStep();
    expect(buf.size).toBe(30);
    const last = buf.frame(buf.size - 1);
    expect(last.bodies.map((b) => b.key)).toEqual([`${ball.id}#0`]);
    expect(last.bodies[0].y).toBeCloseTo(ball.bodies[0].position.y, 3);
    expect(buf.lastTime).toBeCloseTo(app.lab.simTime);
  });
});
