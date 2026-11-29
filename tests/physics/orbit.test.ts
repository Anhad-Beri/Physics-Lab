import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { centreOf, GM_DEFAULT, launchSatellite, vCirc, vEscape } from '../../src/equipment/orbit';
import { readoutFor } from '../../src/equipment/readoutFor';
import { testRc } from '../fixtures/rc';

const sat0 = (lab: Lab) => lab.things.find((t) => t.name === 'Satellite');

describe('orbit sandbox (spec 01 §5.9)', () => {
  it('scaled units: v_circ at 3 m ≈ 2 m/s; the sandbox sets g = 0', () => {
    expect(vCirc(GM_DEFAULT, 3)).toBeCloseTo(2, 6);
    expect(vEscape(GM_DEFAULT, 3)).toBeCloseTo(2 * Math.SQRT2, 6);
    const lab = new Lab();
    lab.add('orbit', { x: 800, y: 430 }, {});
    expect(lab.world.g).toBe(0);
  });

  it('validation: a circular launch at v_circ keeps r within 3% over 3 orbits', () => {
    const lab = new Lab();
    const planet = lab.add('orbit', { x: 800, y: 430 }, {});
    const c = centreOf(planet);
    const r0 = 3;
    const sat = launchSatellite(lab, { x: c.x, y: c.y - r0 * 100 }, { x: vCirc(GM_DEFAULT, r0), y: 0 })!;
    const period = (2 * Math.PI * r0) / vCirc(GM_DEFAULT, r0);
    let rMin = Infinity;
    let rMax = 0;
    let angle = 0;
    let prev = Math.atan2(sat.bodies[0].position.y - c.y, sat.bodies[0].position.x - c.x);
    const steps = Math.round(3 * period * 60);
    for (let i = 0; i < steps; i++) {
      lab.steps(1);
      const p = sat.bodies[0].position;
      const r = Math.hypot(p.x - c.x, p.y - c.y) / 100;
      rMin = Math.min(rMin, r);
      rMax = Math.max(rMax, r);
      const a = Math.atan2(p.y - c.y, p.x - c.x);
      angle += Math.atan2(Math.sin(a - prev), Math.cos(a - prev));
      prev = a;
    }
    expect(rMin).toBeGreaterThan(r0 * 0.97);
    expect(rMax).toBeLessThan(r0 * 1.03);
    // Three full turns (period T = 2πr/v).
    expect(Math.abs(angle) / (2 * Math.PI)).toBeCloseTo(3, 1);
  });

  it('drag to launch: the drag vector is the velocity; readouts show r, v, v_circ, v_esc', () => {
    const lab = new Lab();
    const planet = lab.add('orbit', { x: 800, y: 430 }, {});
    const def = getDef('orbit')!;
    const a = { x: 800, y: 130 };
    const hit = def.hitTest!(planet, a)!;
    expect(hit.part).toBe('launch');
    def.onGrabStart!(planet, 'launch', a, lab);
    // GrabTool passes cursor − (start − partAt(start)).
    const c = def.partAt!(planet, 'launch');
    def.moveTo!(planet, { x: 1000 - (a.x - c.x), y: 130 - (a.y - c.y) }, 'launch');
    expect(sat0(lab)).toBeUndefined();
    def.onGrabEnd!(planet, 'launch', lab);
    const sat = lab.things.find((t) => t.name === 'Satellite')!;
    expect(sat).toBeTruthy();
    expect((sat.bodies[0].velocity.x * 60) / 100).toBeCloseTo(2, 6);
    expect(sat.bodies[0].velocity.y).toBeCloseTo(0, 9);
    expect(sat.data.trail).toBe(true);
    lab.steps(2);
    const lines = readoutFor(sat, testRc()).join(' ');
    expect(lines).toMatch(/r = 3/);
    expect(lines).toMatch(/v_circ = √\(GM\/r\) = 2/);
    expect(lines).toMatch(/v_esc/);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(lab2.things.some((t) => t.type === 'orbit')).toBe(true);
  });

  it('escape speed escapes; below circular speed falls inward', () => {
    const run = (v: number) => {
      const lab = new Lab();
      const planet = lab.add('orbit', { x: 800, y: 430 }, {});
      const c = centreOf(planet);
      const sat = launchSatellite(lab, { x: c.x, y: c.y - 200 }, { x: v, y: 0 })!;
      let rMin = Infinity;
      let rMax = 0;
      for (let i = 0; i < 240; i++) {
        lab.steps(1);
        const r = Math.hypot(sat.bodies[0].position.x - c.x, sat.bodies[0].position.y - c.y);
        rMin = Math.min(rMin, r);
        rMax = Math.max(rMax, r);
      }
      return { rMin, rMax };
    };
    expect(run(vEscape(GM_DEFAULT, 2) * 1.05).rMax).toBeGreaterThan(400);
    expect(run(vCirc(GM_DEFAULT, 2) * 0.7).rMin).toBeLessThan(150);
  });
});
