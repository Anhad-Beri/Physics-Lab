import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { getDef } from '../../src/equipment/registry';
import { SIMPLE_KINDS } from '../../src/equipment/simple';
import { mainBody } from '../../src/equipment/base';
import { Lab } from '../../src/sim/lab';
import { testRc } from '../fixtures/rc';
import { mockCtx } from '../fixtures/mockCanvas';
import Matter from 'matter-js';

describe('simple objects', () => {
  it('every kind creates, draws, reads out and round-trips', () => {
    const lab = new Lab();
    for (const k of SIMPLE_KINDS) {
      const def = getDef(k.type)!;
      const t = lab.add(k.type, { x: 400, y: 300 });
      expect(mainBody(t)!.mass).toBeCloseTo(k.mass);
      const g = mockCtx();
      def.draw(g, t, testRc());
      expect(g.calls.length).toBeGreaterThan(0);
      expect(def.readout!(t, testRc()).length).toBe(5);
      const s = def.serialize(t);
      const lab2 = new Lab();
      lab2.loadThings([s]);
      expect(def.serialize(lab2.things[0])).toEqual(s);
      lab.remove(t.id);
    }
  });

  it('readout: KE, PE and p are physically right', () => {
    const lab = new Lab({ g: 9.81 });
    const t = lab.add('ball', { x: 400, y: 860 - 30 - 200 }, { mass: 2 }); // lowest point 2 m up
    Matter.Body.setVelocity(mainBody(t)!, { x: 5, y: 0 }); // 3 m/s
    const lines = getDef('ball')!.readout!(t, testRc());
    expect(lines[0]).toBe('m = 2 kg');
    expect(lines[1]).toBe('v = 3.00 m/s');
    expect(lines[2]).toBe('KE = ½mv² = 9.00 J');
    expect(lines[3]).toBe('PE = mgh = 39.2 J');
    expect(lines[4]).toBe('p = mv = 6.00 kg·m/s');
  });

  it('props: mass, material, bounce, size, colour, freeze', () => {
    const lab = new Lab();
    const def = getDef('box')!;
    const t = lab.add('box', { x: 400, y: 500 });
    def.setProp(t, 'mass', 5, lab);
    expect(mainBody(t)!.mass).toBeCloseTo(5);
    def.setProp(t, 'material', 'ice', lab);
    expect(def.getProp(t, 'bounce')).toBeCloseTo(0.1);
    def.setProp(t, 'bounce', 0.7, lab);
    expect(mainBody(t)!.restitution).toBeCloseTo(0.7);
    const w0 = mainBody(t)!.bounds.max.x - mainBody(t)!.bounds.min.x;
    def.setProp(t, 'size', 2, lab);
    const b = mainBody(t)!;
    expect(b.bounds.max.x - b.bounds.min.x).toBeCloseTo(w0 * 2, 0);
    expect(b.mass).toBeCloseTo(5);
    expect(lab.world.allBodies()).toContain(b);
    def.setProp(t, 'color', '#123456', lab);
    expect(def.getProp(t, 'color')).toBe('#123456');
    def.setProp(t, 'frozen', true, lab);
    expect(b.isStatic).toBe(true);
    def.setProp(t, 'mass', 3, lab);
    expect(b.isStatic).toBe(true);
    def.setProp(t, 'frozen', false, lab);
    expect(b.mass).toBeCloseTo(3);
  });

  it('hover (equipped) items float until released, frozen + launchV on release', () => {
    const lab = new Lab();
    const t = lab.add('ball', { x: 400, y: 300 }, { hover: true });
    lab.steps(30);
    expect(mainBody(t)!.position.y).toBeCloseTo(300);
    const f = lab.add('box', { x: 800, y: 300 }, { frozen: true, v: { x: 2, y: 0 } });
    expect(f.hover).toBeFalsy();
    lab.release();
    lab.step();
    expect(mainBody(f)!.velocity.x).toBeGreaterThan(3);
    expect(t.hover).toBe(false);
  });

  it('spawn is clamped above the ground and inside the walls', () => {
    const lab = new Lab();
    const t = lab.add('bowling', { x: -100, y: 2000 });
    const b = mainBody(t)!;
    expect(b.bounds.max.y).toBeLessThanOrEqual(860);
    expect(b.bounds.min.x).toBeGreaterThan(0);
  });
});
