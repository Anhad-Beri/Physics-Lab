import { describe, it } from 'vitest';

/**
 * Validation suite skeleton (spec 01 §9). Rows already covered live in their own files
 * (freefall, air, friction, ramp, oscillators, collisions, presets). These are filled in by the task
 * that builds the equipment; each todo names it.
 */
describe('physics validation: pending equipment', () => {
  it.todo('Atwood: a = (m1−m2)g/(m1+m2), m1 = 3, m2 = 1 (5 %) [pulley, T10x machines]');
  it.todo('Lever balance: 2 kg at 1 m vs 1 kg at 2 m, |α| < 0.05 rad/s² [lever, machines]');
  it.todo('Buoyancy: wood (600) floats 60 % submerged (10 %) [fluids]');
  it.todo('Orbit: circular launch keeps r within 3 % over 3 orbits [space]');
  it.todo('Circuit: series, parallel, bridge vs hand-solved (1e-6) [circuit solver]');
  it.todo('Wave tank: measured λ vs c/f (5 %) [waves]');
  it.todo('String: resonance at f1, f2, f3 (3 %) [waves]');
  it.todo('Thin lens: 5 parallel rays converge within 3 px of F [optics]');
  it.todo('Mirror: angle in = angle out (0.5°) [optics]');
  it.todo('Coulomb: F(2r)/F(r) = 1/4 (2 %) [electricity]');
});
