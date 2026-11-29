import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { setupReplay } from '../../src/app/replaySetup';
import { MAX_GHOSTS, strobeGhosts } from '../../src/teaching/trails';

function fallingBall(steps: number, v?: { x: number; y: number }) {
  const app = new App({ bus: new EventBus(), manual: true });
  setupReplay(app);
  const ball = app.lab.add('ball', { x: 300, y: 60 }, v ? { v } : {});
  if (v) app.lab.release();
  for (let i = 0; i < steps; i++) app.simStep();
  return { app, key: `${ball.id}#0` };
}

describe('strobe / multi-exposure (spec 04 §3)', () => {
  it('ghost spacing grows for free fall by g·Δt² (10%)', () => {
    const { app, key } = fallingBall(60);
    const g = strobeGhosts(app.replay!, key, 0.1, 0);
    expect(g.length).toBeGreaterThanOrEqual(6);
    const d = g.slice(1).map((q, i) => q.y - g[i].y);
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThan(d[i - 1]);
    // Second difference = g·Δt² = 9.81 m/s² × 0.01 s² = 9.81 cm = 9.81 px.
    const dd = d.slice(1).map((v, i) => v - d[i]);
    const mean = dd.reduce((s, v) => s + v, 0) / dd.length;
    expect(Math.abs(mean - 9.81) / 9.81).toBeLessThan(0.1);
  });

  it('constant velocity → equal spacing (zero-g)', () => {
    const app = new App({ bus: new EventBus(), manual: true });
    setupReplay(app);
    app.setGravity(0, 'Zero-g');
    const ball = app.lab.add('ball', { x: 200, y: 300 }, {});
    Matter.Body.setVelocity(ball.bodies[0], { x: 3, y: 0 });
    for (let i = 0; i < 60; i++) app.simStep();
    const g = strobeGhosts(app.replay!, `${ball.id}#0`, 0.1, 0);
    const d = g.slice(1).map((q, i) => q.x - g[i].x);
    for (const v of d) expect(v).toBeCloseTo(d[0], 3);
  });

  it('at most 30 ghosts, labels every 5th, interval respected', () => {
    const { app, key } = fallingBall(400);
    const g = strobeGhosts(app.replay!, key, 0.05, 0);
    expect(g).toHaveLength(MAX_GHOSTS);
    expect(g.filter((q) => q.label).map((q) => q.label)).toEqual([
      '0 s',
      '0.25 s',
      '0.5 s',
      '0.75 s',
      '1 s',
      '1.25 s',
    ]);
    expect(strobeGhosts(app.replay!, key, 0.5, 0).length).toBeLessThanOrEqual(14);
  });
});
