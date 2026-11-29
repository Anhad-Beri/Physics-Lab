/**
 * Gas particle simulation (spec 01 §5.8): N equal discs in a box with elastic collisions (spatial hash),
 * wall impulses → pressure, a lid (piston) that sets the volume. Units: px, s. 2D ideal gas:
 * P·A = N·m·⟨v²⟩/2, temperature ∝ ⟨v²⟩.
 */
export const GAS_R = 3;
/** RMS speed (px/s) at the reference temperature. */
export const V_REF = 140;
export const T_REF = 300;
const MASS = 1;

export interface GasBox {
  w: number;
  /** Interior height below the lid (the lid is at y = 0; the floor at y = h). */
  h: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  n: number;
  /** Impulse delivered to the walls since the last reset, and the time it covers. */
  impulse: number;
  time: number;
  /** Lid speed (px/s, + = moving down / compressing) for the current step. */
  lidV: number;
}

/** Deterministic PRNG (mulberry32) so runs repeat. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const vRmsFor = (T: number) => V_REF * Math.sqrt(T / T_REF);

export function makeGas(n: number, w: number, h: number, T: number, seed = 1): GasBox {
  const r = rng(seed);
  const g: GasBox = {
    w,
    h,
    n,
    x: new Float64Array(n),
    y: new Float64Array(n),
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    impulse: 0,
    time: 0,
    lidV: 0,
  };
  for (let i = 0; i < n; i++) {
    g.x[i] = GAS_R + r() * (w - 2 * GAS_R);
    g.y[i] = GAS_R + r() * (h - 2 * GAS_R);
    const a = r() * Math.PI * 2;
    g.vx[i] = Math.cos(a);
    g.vy[i] = Math.sin(a);
  }
  setTemperature(g, T, r);
  return g;
}

/** Mean ⟨v²⟩ (px²/s²). */
export function meanV2(g: GasBox): number {
  let s = 0;
  for (let i = 0; i < g.n; i++) s += g.vx[i] ** 2 + g.vy[i] ** 2;
  return g.n ? s / g.n : 0;
}

export const temperatureOf = (g: GasBox): number => (T_REF * meanV2(g)) / V_REF ** 2;

/** Rescale speeds to temperature T (a 2D Maxwell distribution emerges from collisions). */
export function setTemperature(g: GasBox, T: number, r: () => number = Math.random): void {
  const m2 = meanV2(g);
  const target = vRmsFor(T) ** 2;
  if (m2 < 1e-9) {
    for (let i = 0; i < g.n; i++) {
      const a = r() * Math.PI * 2;
      g.vx[i] = Math.cos(a) * Math.sqrt(target);
      g.vy[i] = Math.sin(a) * Math.sqrt(target);
    }
    return;
  }
  const k = Math.sqrt(target / m2);
  for (let i = 0; i < g.n; i++) {
    g.vx[i] *= k;
    g.vy[i] *= k;
  }
}

/** Move the lid to a new interior height; particles are rescaled into the new box (no work done). */
export function setHeight(g: GasBox, h: number): void {
  const k = (h - 2 * GAS_R) / Math.max(1e-6, g.h - 2 * GAS_R);
  g.h = h;
  for (let i = 0; i < g.n; i++) g.y[i] = GAS_R + Math.max(0, g.y[i] - GAS_R) * k;
}

function collide(g: GasBox, i: number, j: number): void {
  const dx = g.x[j] - g.x[i];
  const dy = g.y[j] - g.y[i];
  const d2 = dx * dx + dy * dy;
  const D = 2 * GAS_R;
  if (d2 >= D * D || d2 === 0) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const rel = (g.vx[i] - g.vx[j]) * nx + (g.vy[i] - g.vy[j]) * ny;
  // Separate overlap symmetrically.
  const push = (D - d) / 2;
  g.x[i] -= nx * push;
  g.y[i] -= ny * push;
  g.x[j] += nx * push;
  g.y[j] += ny * push;
  if (rel <= 0) return;
  g.vx[i] -= rel * nx;
  g.vy[i] -= rel * ny;
  g.vx[j] += rel * nx;
  g.vy[j] += rel * ny;
}

/** Advance by dt seconds (sub-stepped so no particle moves more than its radius per sub-step). */
export function stepGas(g: GasBox, dt: number): void {
  let vmax = Math.abs(g.lidV);
  for (let i = 0; i < g.n; i++) vmax = Math.max(vmax, Math.abs(g.vx[i]), Math.abs(g.vy[i]));
  const n = Math.max(1, Math.ceil((vmax * dt) / GAS_R));
  const h = dt / n;
  const cell = 2 * GAS_R;
  const cols = Math.max(1, Math.ceil(g.w / cell));
  const rows = Math.max(1, Math.ceil(g.h / cell));
  const heads = new Int32Array(cols * rows);
  const next = new Int32Array(g.n);
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < g.n; i++) {
      g.x[i] += g.vx[i] * h;
      g.y[i] += g.vy[i] * h;
      // Walls: left/right/floor fixed; the lid at y = 0 may move (lidV, + = down into the gas).
      if (g.x[i] < GAS_R && g.vx[i] < 0) {
        g.x[i] = GAS_R;
        g.impulse += 2 * MASS * -g.vx[i];
        g.vx[i] = -g.vx[i];
      } else if (g.x[i] > g.w - GAS_R && g.vx[i] > 0) {
        g.x[i] = g.w - GAS_R;
        g.impulse += 2 * MASS * g.vx[i];
        g.vx[i] = -g.vx[i];
      }
      if (g.y[i] > g.h - GAS_R && g.vy[i] > 0) {
        g.y[i] = g.h - GAS_R;
        g.impulse += 2 * MASS * g.vy[i];
        g.vy[i] = -g.vy[i];
      } else if (g.y[i] < GAS_R && g.vy[i] < g.lidV) {
        g.y[i] = GAS_R;
        // Reflect in the lid's frame: v' = 2·v_lid − v.
        g.impulse += MASS * (g.lidV - g.vy[i]) * 2;
        g.vy[i] = 2 * g.lidV - g.vy[i];
      }
    }
    heads.fill(-1);
    for (let i = 0; i < g.n; i++) {
      const cx = Math.min(cols - 1, Math.max(0, Math.floor(g.x[i] / cell)));
      const cy = Math.min(rows - 1, Math.max(0, Math.floor(g.y[i] / cell)));
      const k = cy * cols + cx;
      next[i] = heads[k];
      heads[k] = i;
    }
    for (let i = 0; i < g.n; i++) {
      const cx = Math.min(cols - 1, Math.max(0, Math.floor(g.x[i] / cell)));
      const cy = Math.min(rows - 1, Math.max(0, Math.floor(g.y[i] / cell)));
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          const x = cx + ox;
          const y = cy + oy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          for (let j = heads[y * cols + x]; j >= 0; j = next[j]) if (j > i) collide(g, i, j);
        }
    }
  }
  g.time += dt;
}

/** Pressure (2D: force per unit wall length, sim units) from the impulses since the last reset. */
export const measuredPressure = (g: GasBox): number =>
  g.time > 0 ? g.impulse / g.time / (2 * (g.w + g.h)) : 0;

/** Ideal-gas prediction in the same units: P = N·m·⟨v²⟩ / (2A). */
export const idealPressure = (g: GasBox): number => (g.n * MASS * meanV2(g)) / (2 * g.w * g.h);

/** Speed histogram: counts in `bins` bins from 0 to vMax. */
export function speedHistogram(g: GasBox, bins: number, vMax: number): number[] {
  const out = new Array<number>(bins).fill(0);
  for (let i = 0; i < g.n; i++) {
    const v = Math.hypot(g.vx[i], g.vy[i]);
    out[Math.min(bins - 1, Math.floor((v / vMax) * bins))]++;
  }
  return out;
}
