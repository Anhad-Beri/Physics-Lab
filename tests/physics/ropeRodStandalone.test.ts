import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { mainBody } from '../../src/equipment/base';
import { allDefs, getDef } from '../../src/equipment/registry';
import { testRc } from '../fixtures/rc';

describe('rope and rod as standalone menu items (spec 01 §5.3)', () => {
  it('rope and rod are in the mechanics menu; the attached spring is not', () => {
    const menu = allDefs().filter((d) => d.menu !== false);
    expect(menu.find((d) => d.type === 'rope')?.category).toBe('mechanics');
    expect(menu.find((d) => d.type === 'rod')?.category).toBe('mechanics');
    expect(menu.find((d) => d.type === 'springLink')).toBeUndefined();
  });

  it('a standalone rope hangs a 1 kg ball 1.5 m below the point; T ≈ m·g; slack when lifted', () => {
    const lab = new Lab();
    const rope = lab.add('rope', { x: 800, y: 200 });
    const ball = lab.things.find((t) => t.type === 'ball')!;
    expect(ball).toBeTruthy();
    lab.steps(120);
    const b = mainBody(ball)!;
    expect(Math.hypot(b.position.x - 800, b.position.y - 200)).toBeCloseTo(150, -0.3);
    const def = getDef('rope')!;
    const tension = rope.data.tension as number;
    expect(tension).toBeGreaterThan(9.81 * 0.95);
    expect(tension).toBeLessThan(9.81 * 1.05);
    expect(def.readout!(rope, testRc())[1]).toMatch(/^T = 9\.\d+ N/);
    // Lift the ball above the point: the rope goes slack (T = 0).
    Matter.Body.setPosition(b, { x: 800, y: 150 });
    Matter.Body.setVelocity(b, { x: 0, y: -2 });
    lab.steps(2);
    expect(def.readout!(rope, testRc())[1]).toBe('slack (T = 0)');
  });

  it('a standalone rod pushes: the bob held above the point stays at length', () => {
    const lab = new Lab();
    lab.add('rod', { x: 800, y: 400 });
    const ball = lab.things.find((t) => t.type === 'ball')!;
    const b = mainBody(ball)!;
    // Flip it upright and push it toward the pivot.
    Matter.Body.setPosition(b, { x: 800, y: 250 });
    Matter.Body.setVelocity(b, { x: 0, y: 3 });
    lab.steps(3);
    expect(Math.hypot(b.position.x - 800, b.position.y - 400)).toBeGreaterThan(140);
  });

  it('serializes with its bob and reloads attached', () => {
    const lab = new Lab();
    lab.add('rope', { x: 600, y: 200 });
    const s = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(s);
    lab2.steps(60);
    const rope = lab2.things.find((t) => t.type === 'rope')!;
    const ball = lab2.things.find((t) => t.type === 'ball')!;
    expect((rope.data.b as { id: string }).id).toBe(ball.id);
    expect(mainBody(ball)!.position.y).toBeGreaterThan(330);
    expect(mainBody(ball)!.position.y).toBeLessThan(360);
  });
});
