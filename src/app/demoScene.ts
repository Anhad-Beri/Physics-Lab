import type { Lab } from '../sim/lab';
import Matter from 'matter-js';
import { mainBody } from '../equipment/base';
import { surfacePoint } from '../equipment/surfaces';

/** A deterministic scene used for visual snapshots and the dev playground. */
export function buildDemoScene(lab: Lab): void {
  const ramp = lab.add('ramp', { x: 420, y: 700 }, { angle: 25, mu: 0.2 });
  lab.add('box', surfacePoint(ramp, 0.25, 33), { mass: 2, angle: mainBody(ramp)!.angle, frozen: true });
  const ball = lab.add('ball', { x: 900, y: 500 }, { mass: 1 });
  Matter.Body.setVelocity(mainBody(ball)!, { x: 4, y: -2 });
  lab.add('bowling', { x: 1060, y: 820 });
  lab.add('feather', { x: 1200, y: 300 }, { frozen: true });
  lab.add('pendulum', { x: 1380, y: 120 }, { length: 2.4, angle0: 25 });
  lab.add('spring', { x: 700, y: 80 }, { k: 20, mass: 1 });
  lab.add('platform', { x: 1300, y: 600 });
  lab.add('apple', { x: 1300, y: 560 }, { frozen: true });
}
