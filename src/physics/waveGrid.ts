/**
 * 2D scalar wave equation on a grid (spec 01 §5.6), FDTD:
 *   u_next = 2u − u_prev + C²·∇²u,  C = c·dt/dx ≤ 0.5 (sub-steps keep it there)
 * with an absorbing sponge layer (12 cells; damped form u_next = (2u − (1−σ)u_prev + C²∇²u)/(1+σ)) and barrier cells held at u = 0.
 * Units: cell size in metres, c in m/s, time in s.
 */
export interface WaveSource {
  /** Cell coordinates (j = −1: a plane-wave source driving the whole column i). */
  i: number;
  j: number;
  f: number;
  A: number;
  phase: number;
}

export const SPONGE_CELLS = 12;
const SPONGE_MAX = 0.3;
export const MAX_COURANT = 0.5;

export class WaveGrid {
  readonly nx: number;
  readonly ny: number;
  u: Float32Array;
  prev: Float32Array;
  next: Float32Array;
  readonly barrier: Uint8Array;
  /** Per-cell damping σ (0 = none). */
  private readonly sigma: Float32Array;
  t = 0;

  constructor(
    nx: number,
    ny: number,
    /** Cell size (m). */
    readonly dx: number,
    /** Sponge thickness (cells); 0 = reflecting edges. */
    sponge = SPONGE_CELLS,
  ) {
    this.nx = nx;
    this.ny = ny;
    const n = nx * ny;
    this.u = new Float32Array(n);
    this.prev = new Float32Array(n);
    this.next = new Float32Array(n);
    this.barrier = new Uint8Array(n);
    this.sigma = new Float32Array(n);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const d = Math.min(i, j, nx - 1 - i, ny - 1 - j);
        const s = d < sponge ? ((sponge - d) / sponge) ** 2 * SPONGE_MAX : 0;
        this.sigma[j * nx + i] = s;
      }
  }

  idx(i: number, j: number): number {
    return j * this.nx + i;
  }

  clear(): void {
    this.u.fill(0);
    this.prev.fill(0);
    this.next.fill(0);
    this.t = 0;
  }

  /** Sub-steps needed so the Courant number stays ≤ 0.5. */
  static substeps(c: number, dt: number, dx: number): number {
    return Math.max(1, Math.ceil((c * dt) / dx / MAX_COURANT - 1e-9));
  }

  /** Advance by dt seconds at wave speed c (m/s); sources are hard (driven) cells. */
  step(dt: number, c: number, sources: readonly WaveSource[]): void {
    const n = WaveGrid.substeps(c, dt, this.dx);
    const h = dt / n;
    const C2 = ((c * h) / this.dx) ** 2;
    const { nx, ny, barrier, sigma } = this;
    for (let s = 0; s < n; s++) {
      const u = this.u;
      const p = this.prev;
      const q = this.next;
      for (let j = 1; j < ny - 1; j++) {
        const row = j * nx;
        for (let i = 1; i < nx - 1; i++) {
          const k = row + i;
          if (barrier[k]) {
            q[k] = 0;
            continue;
          }
          const lap = u[k - 1] + u[k + 1] + u[k - nx] + u[k + nx] - 4 * u[k];
          const sg = sigma[k];
          q[k] = (2 * u[k] - (1 - sg) * p[k] + C2 * lap) / (1 + sg);
        }
      }
      this.t += h;
      for (const src of sources) {
        // Ramp in over two periods (smoothstep) so no slow start-up offset lingers.
        const x = Math.min(1, (this.t * src.f) / 2);
        const env = x * x * (3 - 2 * x);
        const v = env * src.A * Math.sin(2 * Math.PI * src.f * this.t + src.phase);
        if (src.i < 1 || src.i >= nx - 1) continue;
        if (src.j === -1) {
          for (let j = 1; j < ny - 1; j++) if (!barrier[j * nx + src.i]) q[j * nx + src.i] = v;
          continue;
        }
        if (src.j < 1 || src.j >= ny - 1) continue;
        q[this.idx(src.i, src.j)] = v;
      }
      // Rotate buffers: prev ← u ← next.
      this.prev = u;
      this.u = q;
      this.next = p;
    }
  }

  /** Mark barrier cells along a polyline (cell coords), `thick` cells wide. */
  paintLine(a: { x: number; y: number }, b: { x: number; y: number }, thick = 2): void {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(L * 2));
    const r = thick / 2;
    for (let s = 0; s <= steps; s++) {
      const x = a.x + ((b.x - a.x) * s) / steps;
      const y = a.y + ((b.y - a.y) * s) / steps;
      for (let j = Math.floor(y - r); j <= Math.ceil(y + r); j++)
        for (let i = Math.floor(x - r); i <= Math.ceil(x + r); i++) {
          if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) continue;
          if (Math.hypot(i - x, j - y) <= r) this.barrier[this.idx(i, j)] = 1;
        }
    }
  }
}

/** Measure the wavelength (in cells) along row j between columns i0 and i1: mean spacing of wave crests. */
export function measureWavelength(g: WaveGrid, j: number, i0: number, i1: number): number | null {
  let max = 0;
  for (let i = i0; i <= i1; i++) max = Math.max(max, Math.abs(g.u[g.idx(i, j)]));
  const crests: number[] = [];
  for (let i = i0 + 1; i < i1; i++) {
    const a = g.u[g.idx(i - 1, j)];
    const b = g.u[g.idx(i, j)];
    const c = g.u[g.idx(i + 1, j)];
    if (b > a && b >= c && b > 0.2 * max) {
      // Parabolic peak refinement.
      const den = a - 2 * b + c;
      crests.push(i + (den ? (0.5 * (a - c)) / den : 0));
    }
  }
  if (crests.length < 2) return null;
  return (crests[crests.length - 1] - crests[0]) / (crests.length - 1);
}
