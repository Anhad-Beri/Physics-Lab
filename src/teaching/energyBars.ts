import type Matter from 'matter-js';
import type { Thing } from '../core/types';
import { mainBody } from '../equipment/base';
import { springState } from '../equipment/connectors';
import { linkEnds } from '../equipment/links';
import { heightOf, speedOf } from '../equipment/readouts';

/** Energy budget in joules (spec 04 §7). */
export interface EnergyBudget {
  KE: number;
  PEg: number;
  PEs: number;
  thermal: number;
  total: number;
}

/** Translational + rotational KE (J) with the inertia the simulation itself uses. */
export function kineticEnergy(b: Matter.Body): number {
  if (b.isStatic) return 0;
  const v = speedOf(b);
  let ke = 0.5 * b.mass * v * v;
  if (Number.isFinite(b.inertia) && b.inertia > 0) {
    const w = b.angularVelocity * 60; // rad/s
    ke += 0.5 * (b.inertia / 1e4) * w * w; // inertia: kg·px² → kg·m²
  }
  return ke;
}

/** Spring PE (J) stored in a spring thing or a spring link, else 0. */
export function springEnergy(t: Thing): number {
  if (t.type === 'spring') {
    const { ext } = springState(t);
    return 0.5 * Number(t.data.k) * ext * ext;
  }
  if (t.type === 'springLink') {
    const e = linkEnds(t);
    if (!e) return 0;
    const len = Math.hypot(e.b.p.x - e.a.p.x, e.b.p.y - e.a.p.y);
    const ext = (len - Number(t.data.len)) / 100;
    return 0.5 * Number(t.data.k) * ext * ext;
  }
  return 0;
}

/** Springs that act on `t` (its own spring, or links with an end on it). */
function springsOn(t: Thing, all: readonly Thing[]): Thing[] {
  const out = t.type === 'spring' ? [t] : [];
  for (const l of all) {
    if (l.type !== 'springLink') continue;
    const e = linkEnds(l);
    if (e && (e.a.id === t.id || e.b.id === t.id)) out.push(l);
  }
  return out;
}

/** Mechanical energy of one thing, or of the whole scene when `target` is null. */
export function mechanical(
  things: readonly Thing[],
  target: Thing | null,
  g: number,
): Omit<EnergyBudget, 'thermal' | 'total'> {
  const list = target ? [target] : things;
  let KE = 0;
  let PEg = 0;
  for (const t of list) {
    for (const b of t.bodies) {
      if (b.isStatic) continue;
      KE += kineticEnergy(b);
      PEg += b.mass * g * heightOf(b);
    }
  }
  const springs = target
    ? springsOn(target, things)
    : things.filter((t) => t.type === 'spring' || t.type === 'springLink');
  const PEs = springs.reduce((s, t) => s + springEnergy(t), 0);
  return { KE, PEg, PEs };
}

/**
 * Thermal = E_initial − current mechanical energy (≥ 0). E_initial follows the mechanical energy while
 * the scene is being set up (held, frozen, edited) or whenever energy is added, so it is effectively
 * captured at Release / grab-release.
 */
export class EnergyLedger {
  private baseline: number | null = null;

  reset(): void {
    this.baseline = null;
  }

  update(m: Omit<EnergyBudget, 'thermal' | 'total'>, settingUp: boolean): EnergyBudget {
    const mech = m.KE + m.PEg + m.PEs;
    if (settingUp || this.baseline === null || mech > this.baseline) this.baseline = mech;
    const thermal = Math.max(0, this.baseline - mech);
    return { ...m, thermal, total: mech + thermal };
  }
}

/** Convenience: the main body of a thing (for pinned placement). */
export const anchorBody = (t: Thing | undefined): Matter.Body | undefined => (t ? mainBody(t) : undefined);
