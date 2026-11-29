import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';

/** Spec 10 §4: the physics step with 100 dynamic bodies stays under 4 ms in Node. */
describe('physics performance', () => {
  it('100 bodies: mean step < 4 ms (piled up, colliding, with custom friction + drag)', () => {
    const lab = new Lab();
    lab.world.air = true;
    lab.add('ramp', { x: 500, y: 760 });
    for (let i = 0; i < 100; i++) {
      const type = i % 3 === 0 ? 'box' : i % 3 === 1 ? 'ball' : 'tennisball';
      lab.add(type, { x: 150 + (i % 20) * 65, y: 80 + Math.floor(i / 20) * 70 });
    }
    // Warm up: bodies fall and pile up (the costly contact-heavy state).
    for (let i = 0; i < 240; i++) lab.step();
    const N = 300;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) lab.step();
    const mean = (performance.now() - t0) / N;
    console.log(`[perf] physics step, 100 bodies: ${mean.toFixed(2)} ms`);
    expect(lab.things.length).toBe(101);
    expect(mean).toBeLessThan(4);
  });
});
