import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { mainBody } from '../../src/equipment/base';
import { getDef } from '../../src/equipment/registry';
import { testRc } from '../fixtures/rc';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('rope / rod / spring links (spec 01 §5.3)', () => {
  it('a rope holds a hanging mass at its length (±1%), tension ≈ m·g', () => {
    const lab = new Lab();
    const ball = lab.add('ball', { x: 800, y: 400 }, { mass: 2 });
    const anchor = { x: 800, y: 150 };
    const rope = lab.add(
      'rope',
      { x: 0, y: 0 },
      { a: { id: null, off: anchor }, b: { id: ball.id, off: { x: 0, y: 0 } } },
    );
    expect(getDef('rope')!.getProp(rope, 'length')).toBeCloseTo(2.5, 5);
    lab.steps(60 * 3);
    const b = mainBody(ball)!;
    const L = dist(b.position, anchor);
    expect(Math.abs(L - 250) / 250).toBeLessThan(0.01);
    const T = rope.data.tension as number;
    expect(Math.abs(T - 2 * 9.81) / (2 * 9.81)).toBeLessThan(0.05);
    expect(getDef('rope')!.readout!(rope, testRc())[1]).toMatch(/^T = 19\.[6-9]|^T = 20\.[0-5]/);
  });

  it('the rope goes slack when the mass is pushed toward the anchor', () => {
    const lab = new Lab();
    const ball = lab.add('ball', { x: 800, y: 400 }, { mass: 1 });
    const anchor = { x: 800, y: 150 };
    const rope = lab.add(
      'rope',
      { x: 0, y: 0 },
      { a: { id: null, off: anchor }, b: { id: ball.id, off: { x: 0, y: 0 } } },
    );
    lab.steps(60);
    const b = mainBody(ball)!;
    // Push upward at 4 m/s.
    Matter.Body.setVelocity(b, { x: 0, y: -(4 * 100) / 60 });
    lab.steps(10);
    expect(dist(b.position, anchor)).toBeLessThan(240);
    lab.steps(3);
    expect(rope.data.tension as number).toBeLessThan(0.5);
    expect(getDef('rope')!.readout!(rope, testRc())[1]).toMatch(/slack/);
    // Falls back and is caught at L again.
    lab.steps(120);
    expect(dist(b.position, anchor)).toBeLessThanOrEqual(250 * 1.01);
  });

  it('a pendulum on a rope swings with T ≈ 2π√(L/g) (small angle, 3%)', () => {
    const lab = new Lab();
    const anchor = { x: 800, y: 100 };
    const L = 300;
    const ang = (8 * Math.PI) / 180;
    const ball = lab.add(
      'ball',
      { x: anchor.x + L * Math.sin(ang), y: anchor.y + L * Math.cos(ang) },
      { mass: 1, size: 0.4 },
    );
    lab.add(
      'rope',
      { x: 0, y: 0 },
      { a: { id: null, off: anchor }, b: { id: ball.id, off: { x: 0, y: 0 } } },
    );
    const b = mainBody(ball)!;
    const crossings: number[] = [];
    let prev = b.position.x - anchor.x;
    for (let i = 1; i < 60 * 8; i++) {
      lab.steps(1);
      const cur = b.position.x - anchor.x;
      if (prev > 0 && cur <= 0) crossings.push(i);
      prev = cur;
    }
    const T = (crossings.at(-1)! - crossings[0]) / (crossings.length - 1) / 60;
    const expected = 2 * Math.PI * Math.sqrt(3 / 9.81);
    expect(Math.abs(T - expected) / expected).toBeLessThan(0.03);
  });

  it('a rod pushes as well as pulls (keeps its length under compression)', () => {
    const lab = new Lab();
    const ball = lab.add('ball', { x: 800, y: 400 }, { mass: 1 });
    const anchor = { x: 800, y: 600 }; // anchor BELOW: the rod holds the ball up like a stick
    lab.add('rod', { x: 0, y: 0 }, { a: { id: null, off: anchor }, b: { id: ball.id, off: { x: 0, y: 0 } } });
    lab.steps(30);
    expect(Math.abs(dist(mainBody(ball)!.position, anchor) - 200)).toBeLessThan(3);
  });

  it('a spring between two balls oscillates with T = 2π√(μ/k) (reduced mass, 3%)', () => {
    const lab = new Lab();
    lab.world.g = 0;
    lab.world.engine.gravity.y = 0;
    const a = lab.add('ball', { x: 600, y: 400 }, { mass: 1 });
    const b = lab.add('ball', { x: 900, y: 400 }, { mass: 1 });
    lab.add(
      'springLink',
      { x: 0, y: 0 },
      { a: { id: a.id, off: { x: 0, y: 0 } }, b: { id: b.id, off: { x: 0, y: 0 } }, len: 250, k: 20 },
    );
    const pa = mainBody(a)!;
    const pb = mainBody(b)!;
    const ext: number[] = [];
    for (let i = 0; i < 60 * 6; i++) {
      lab.steps(1);
      ext.push(pb.position.x - pa.position.x - 250);
    }
    const ups: number[] = [];
    for (let i = 1; i < ext.length; i++) if (ext[i - 1] < 0 && ext[i] >= 0) ups.push(i);
    const T = (ups.at(-1)! - ups[0]) / (ups.length - 1) / 60;
    const expected = 2 * Math.PI * Math.sqrt(0.5 / 20);
    expect(Math.abs(T - expected) / expected).toBeLessThan(0.03);
  });

  it('an orphaned end pins where it was; round-trip keeps ends and length', () => {
    const lab = new Lab();
    const ball = lab.add('ball', { x: 800, y: 400 }, {});
    const rope = lab.add(
      'rope',
      { x: 0, y: 0 },
      { a: { id: null, off: { x: 800, y: 150 } }, b: { id: ball.id, off: { x: 0, y: 0 } } },
    );
    lab.steps(2);
    const s = getDef('rope')!.serialize(rope);
    expect(s.data).toMatchObject({ len: 250, a: { id: null }, b: { id: ball.id } });
    lab.remove(ball.id);
    lab.steps(1);
    expect((rope.data.b as { id: string | null }).id).toBeNull();
  });
});

import Matter from 'matter-js';
