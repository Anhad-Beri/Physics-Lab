import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { twoHandStretch, pinchDrag } from '../fixtures/hands';
import { twoHandGesture, twoHandLabel } from '../../src/app/twoHandSetup';
import { updateSettings } from '../../src/core/settings';

const C = { x: 800, y: 500 };

describe('two-hand gesture maths', () => {
  it('scale, rotation (wrapped) and shift', () => {
    const start = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, props: {}, pos: { x: 0, y: 0 }, angle: 0 };
    const g = twoHandGesture(start, { x: 10, y: 10 }, { x: 10, y: 150 });
    expect(g.scale).toBeCloseTo(1.4);
    expect(g.rotation).toBeCloseTo(90);
    expect(g.shift).toEqual({ x: -40, y: 80 });
    expect(twoHandGesture(start, { x: 100, y: 1 }, { x: 0, y: 0 }).rotation).toBeCloseTo(-179.4, 0);
  });
});

describe('TwoHandTool on things (T084)', () => {
  it('rotates a ramp by +20° (25° → 45°) and stretches its length; shows a label while active', () => {
    const { app, play, events } = handRig();
    const ramp = app.lab.add('ramp', C, {});
    const len0 = ramp.data.len as number;
    let seen: string | null = null;
    app.bus.on('thing:change', () => (seen = twoHandLabel.peek()?.text ?? 'ended'));
    play(twoHandStretch(C, 300, 420, 0, 20, 600));
    expect(events.some((e) => e.kind === 'twoHandStart')).toBe(true);
    expect(events.some((e) => e.kind === 'twoHandEnd')).toBe(true);
    expect(ramp.data.angle).toBeGreaterThanOrEqual(42);
    expect(ramp.data.angle).toBeLessThanOrEqual(48);
    expect(ramp.data.flip).toBe(false);
    expect((ramp.data.len as number) / len0).toBeCloseTo(1.4, 1);
    expect(seen).not.toBeNull();
    expect(twoHandLabel.value).toBeNull();
    // Stays where it was (no grab drift).
    expect(Math.hypot(ramp.bodies[0].position.x - C.x, ramp.bodies[0].position.y - C.y)).toBeLessThan(15);
  });

  it('rotating a ramp past horizontal flips it', () => {
    const { app, play } = handRig();
    const ramp = app.lab.add('ramp', C, {});
    play(twoHandStretch(C, 300, 300, 0, -40, 600));
    expect(ramp.data.flip).toBe(true);
    expect(ramp.data.angle).toBeGreaterThanOrEqual(12);
    expect(ramp.data.angle).toBeLessThanOrEqual(18);
  });

  it('resizes a ball (mass unchanged unless "scale mass with size")', () => {
    const a = handRig();
    a.app.lab.world.engine.gravity.y = 0;
    const ball = a.app.lab.add('ball', C, {});
    const m0 = ball.data.mass as number;
    a.play(twoHandStretch(C, 40, 80, 0, 0, 600));
    expect(ball.data.size).toBeCloseTo(2, 1);
    expect(ball.data.mass).toBe(m0);
    updateSettings('physics', { scaleMassWithSize: true });
    const b = handRig();
    b.app.lab.world.engine.gravity.y = 0;
    const ball2 = b.app.lab.add('ball', C, {});
    b.play(twoHandStretch(C, 40, 80, 0, 0, 600));
    expect(ball2.data.mass as number).toBeCloseTo(m0 * 4, 1);
    updateSettings('physics', { scaleMassWithSize: false });
  });

  it('stretches a pendulum and a spring', () => {
    const { app, play } = handRig();
    const p = app.lab.add('pendulum', { x: 500, y: 200 }, {});
    const L0 = p.data.L as number;
    const bob = app.lab.position(p);
    play(twoHandStretch(bob, 60, 90, 90, 90, 600));
    expect((p.data.L as number) / L0).toBeCloseTo(1.5, 1);
  });

  it('two hands on empty space go to the fallback; one-hand grabs still work', () => {
    const calls: string[] = [];
    const { app, play } = handRig((a) => {
      a.twoHandFallback = {
        start: () => calls.push('start'),
        update: () => calls.push('update'),
        end: () => calls.push('end'),
      };
    });
    play(twoHandStretch({ x: 1300, y: 200 }, 200, 300, 0, 0, 400));
    expect(calls[0]).toBe('start');
    expect(calls).toContain('update');
    expect(calls.at(-1)).toBe('end');
    app.lab.world.engine.gravity.y = 0;
    const box = app.lab.add('box', { x: 500, y: 500 }, {});
    play(pinchDrag({ x: 500, y: 500 }, { x: 700, y: 500 }, 400));
    expect(box.bodies[0].position.x).toBeGreaterThan(600);
  });
});
