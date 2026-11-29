import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';
import '../../src/equipment';
import { getDef } from '../../src/equipment/registry';
import { MATERIALS } from '../../src/equipment/materials';
import { Lab } from '../../src/sim/lab';

const G = 9.81;

/** A box sliding on the ground at v0 (m/s): distance (m) until it stops. */
function slide(material: string, v0 = 2): number {
  const lab = new Lab();
  const box = lab.add('box', { x: 200, y: 860 - 32 }, { material, mass: 2 });
  lab.steps(30); // settle
  const b = box.bodies[0];
  const x0 = b.position.x;
  Matter.Body.setVelocity(b, { x: (v0 * 100) / 60, y: 0 });
  for (let i = 0; i < 60 * 12; i++) {
    lab.steps(1);
    if (i > 10 && Math.abs(b.velocity.x) < 1e-3) break;
  }
  return (b.position.x - x0) / 100;
}

describe('materials (spec 01 §4)', () => {
  it('ice slides far, rubber barely: d = v²/(2μg) with μ = min(ground, material)', () => {
    const ice = slide('ice');
    const rubber = slide('rubber');
    const groundMu = 0.5;
    const expIce = 4 / (2 * Math.min(groundMu, MATERIALS.ice.mu) * G);
    const expRubber = 4 / (2 * Math.min(groundMu, MATERIALS.rubber.mu) * G);
    expect(ice).toBeGreaterThan(expIce * 0.85);
    expect(ice).toBeLessThan(expIce * 1.15);
    expect(rubber).toBeGreaterThan(expRubber * 0.7);
    expect(rubber).toBeLessThan(expRubber * 1.3);
    expect(ice).toBeGreaterThan(10 * rubber);
  });

  it('material sets bounciness and colour; a chosen colour sticks; size keeps mass', () => {
    const lab = new Lab();
    const def = getDef('ball')!;
    const t = lab.add('ball', { x: 800, y: 300 }, {});
    def.setProp(t, 'material', 'steel', lab);
    expect(def.getProp(t, 'bounce')).toBe(MATERIALS.steel.restitution);
    expect(def.getProp(t, 'color')).toBe(MATERIALS.steel.color);
    def.setProp(t, 'color', '#ff00ff', lab);
    def.setProp(t, 'material', 'foam', lab);
    expect(def.getProp(t, 'color')).toBe('#ff00ff');
    expect(def.getProp(t, 'bounce')).toBe(MATERIALS.foam.restitution);
    def.setProp(t, 'size', 2, lab);
    expect(t.bodies[0].mass).toBeCloseTo(def.getProp(t, 'mass') as number);
    expect(def.getProp(t, 'size')).toBe(2);
  });

  it('a steel ball bounces lower than a rubber one', () => {
    const peak = (material: string) => {
      const lab = new Lab();
      const t = lab.add('ball', { x: 800, y: 360 }, { material });
      const b = t.bodies[0];
      let hit = false;
      let top = Infinity;
      for (let i = 0; i < 300; i++) {
        lab.steps(1);
        if (b.velocity.y < 0) hit = true;
        if (hit) top = Math.min(top, b.position.y);
      }
      return 860 - 30 - top;
    };
    expect(peak('rubber')).toBeGreaterThan(2 * peak('steel'));
  });
});
