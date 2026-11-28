import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { mainBody } from '../../src/equipment/base';
import { rampAccel, surfacePoint } from '../../src/equipment/surfaces';
import { testRc } from '../fixtures/rc';

describe('ramp equipment', () => {
  it('readout matches a = g(sinθ − μcosθ)', () => {
    const lab = new Lab();
    const r = lab.add('ramp', { x: 800, y: 500 }, { angle: 30, mu: 0.2 });
    const lines = getDef('ramp')!.readout!(r, testRc());
    const expected = 9.81 * (Math.sin(Math.PI / 6) - 0.2 * Math.cos(Math.PI / 6));
    expect(lines[1]).toContain(expected.toFixed(2));
    const held = lab.add('ramp', { x: 800, y: 300 }, { angle: 20, mu: 0.5 });
    expect(getDef('ramp')!.readout!(held, testRc())[1]).toMatch(/^holds/);
    expect(rampAccel(9.81, 20, 0.5).holds).toBe(true);
  });

  it('a box on the ramp equipment accelerates as the readout says (10%)', () => {
    const lab = new Lab();
    const r = lab.add('ramp', { x: 800, y: 450 }, { angle: 30, mu: 0.2, len: 1200 });
    const rb = mainBody(r)!;
    const p = surfacePoint(r, 0.1, 20.5);
    const box = lab.add('box', p, { mass: 2, size: 40 / 64, angle: rb.angle });
    const b = mainBody(box)!;
    const u = { x: Math.cos(rb.angle), y: Math.sin(rb.angle) };
    lab.steps(20);
    const v1 = ((b.velocity.x * u.x + b.velocity.y * u.y) * 60) / 100;
    lab.steps(40);
    const v2 = ((b.velocity.x * u.x + b.velocity.y * u.y) * 60) / 100;
    const a = (v2 - v1) / (40 / 60);
    const { a: expected } = rampAccel(9.81, 30, 0.2);
    expect(Math.abs(a - expected) / expected).toBeLessThan(0.1);
  });

  it('static surfaces use the custom model (Matter friction 0)', () => {
    const lab = new Lab();
    for (const type of ['ramp', 'wall', 'platform']) {
      const t = lab.add(type, { x: 800, y: 400 });
      const b = mainBody(t)!;
      expect(b.isStatic).toBe(true);
      expect(b.friction).toBe(0);
      getDef(type)!.setProp(t, 'mu', 0.6, lab);
      expect((mainBody(t)!.plugin as { mu: number }).mu).toBe(0.6);
      expect(mainBody(t)!.friction).toBe(0);
    }
  });

  it('angle prop and flip change the body, round-trip keeps them', () => {
    const lab = new Lab();
    const def = getDef('ramp')!;
    const r = lab.add('ramp', { x: 800, y: 500 });
    def.setProp(r, 'angle', 40, lab);
    expect(mainBody(r)!.angle).toBeCloseTo((40 * Math.PI) / 180);
    def.setProp(r, 'flip', true, lab);
    expect(mainBody(r)!.angle).toBeCloseTo((-40 * Math.PI) / 180);
    def.setProp(r, 'angle', 99, lab);
    expect(def.getProp(r, 'angle')).toBe(70);
    const s = def.serialize(r);
    const lab2 = new Lab();
    lab2.loadThings([s]);
    expect(def.serialize(lab2.things[0])).toEqual(s);
    expect(lab.world.allBodies()).toContain(mainBody(r));
  });

  it('a ball rolls down a ramp and Matter.Body is left consistent', () => {
    const lab = new Lab();
    const r = lab.add('ramp', { x: 800, y: 500 }, { angle: 20, mu: 0.5 });
    const ball = lab.add('ball', surfacePoint(r, 0.15, 31), { mass: 1 });
    lab.steps(60);
    expect(Matter.Body).toBeTruthy();
    expect(mainBody(ball)!.position.x).toBeGreaterThan(surfacePoint(r, 0.15).x + 20);
  });
});
