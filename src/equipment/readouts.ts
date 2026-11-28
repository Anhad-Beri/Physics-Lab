import type Matter from 'matter-js';
import type { RenderCtx } from '../core/types';
import { GROUND_Y, PX_PER_M } from '../core/units';
import { massStr } from '../core/format';

export const speedOf = (b: Matter.Body): number =>
  b.isStatic ? 0 : (Math.hypot(b.velocity.x, b.velocity.y) * 60) / PX_PER_M;

/** Height (m) of the body's lowest point above the ground. */
export const heightOf = (b: Matter.Body): number => Math.max(0, (GROUND_Y - b.bounds.max.y) / PX_PER_M);

export interface Energies {
  KE: number;
  PE: number;
  v: number;
  p: number;
  h: number;
}

export function energies(b: Matter.Body, m: number, g: number): Energies {
  const v = speedOf(b);
  const h = heightOf(b);
  return { v, h, KE: 0.5 * m * v * v, PE: m * g * h, p: m * v };
}

/** m, v, KE, PE, p readout lines (spec 01 §5.1). */
export function motionReadout(b: Matter.Body, m: number, rc: Pick<RenderCtx, 'fmt' | 'g'>): string[] {
  const e = energies(b, m, rc.g);
  return [
    `m = ${massStr(m)}`,
    `v = ${rc.fmt(e.v, 'm/s')}`,
    `KE = ½mv² = ${rc.fmt(e.KE, 'J')}`,
    `PE = mgh = ${rc.fmt(e.PE, 'J')}`,
    `p = mv = ${rc.fmt(e.p, 'kg·m/s')}`,
  ];
}
