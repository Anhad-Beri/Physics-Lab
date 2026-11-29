import type { Vec } from '../core/types';
import { PX_PER_M } from '../core/units';

/** Where along p0 → p1 (0..1) the motion crosses segment a–b, or null. */
export function crossing(p0: Vec, p1: Vec, a: Vec, b: Vec): number | null {
  const r = { x: p1.x - p0.x, y: p1.y - p0.y };
  const s = { x: b.x - a.x, y: b.y - a.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const q = { x: a.x - p0.x, y: a.y - p0.y };
  const u = (q.x * s.y - q.y * s.x) / den; // along the motion
  const w = (q.x * r.y - q.y * r.x) / den; // along the gate
  return u > 0 && u <= 1 && w >= 0 && w <= 1 ? u : null;
}

export interface GateReading {
  thingId: string;
  /** Sim time of the crossing (s). */
  t: number;
  /** Speed at the crossing (m/s). */
  v: number;
}

export const MAX_READINGS = 3;

/** Two-gate timing: Δt and average speed over the distance between the gate centres. */
export function twoGate(
  aCentre: Vec,
  bCentre: Vec,
  tA: number,
  tB: number,
): { dt: number; vAvg: number } | null {
  const dt = tB - tA;
  if (dt <= 1e-6) return null;
  const d = Math.hypot(bCentre.x - aCentre.x, bCentre.y - aCentre.y) / PX_PER_M;
  return { dt, vAvg: d / dt };
}
