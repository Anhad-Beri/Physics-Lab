import type { RenderCtx, Thing, Vec } from '../core/types';
import { PX_PER_M } from '../core/units';
import { stripFormulas } from '../core/format';
import { thingPosition } from './base';
import { getDef } from './registry';

/** Position relative to the axes origin, in metres (x right, y up). */
export function relativePosition(p: Vec, origin: Vec): Vec {
  return { x: (p.x - origin.x) / PX_PER_M, y: (origin.y - p.y) / PX_PER_M };
}

/** Extra lines other equipment adds to a thing's readout (e.g. buoyancy from a water tank). */
export const readoutExtras: ((t: Thing, rc: RenderCtx) => string[])[] = [];

/**
 * A thing's readout lines (canvas box and properties panel). With axes on, a position line relative
 * to the origin is added for things that move.
 */
export function readoutFor(t: Thing, rc: RenderCtx): string[] {
  const raw = [...(getDef(t.type)?.readout?.(t, rc) ?? []), ...readoutExtras.flatMap((x) => x(t, rc))];
  const lines = rc.formulas === false ? raw.map(stripFormulas) : raw;
  if (rc.origin && t.bodies.some((b) => !b.isStatic)) {
    const p = relativePosition(getDef(t.type)?.position?.(t) ?? thingPosition(t), rc.origin);
    return [...lines, `(x, y) = (${rc.fmt(p.x)}, ${rc.fmt(p.y)}) m`];
  }
  return lines;
}
