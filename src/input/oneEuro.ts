import type { Vec } from '../core/types';

/**
 * One-Euro filter (Casiez et al. 2012): a low-pass whose cutoff rises with speed, so a still hand is
 * steady (low cutoff, little jitter) and a fast hand has little lag. Time in ms, values in stage px.
 */
export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;

  constructor(
    public minCutoff = 1,
    public beta = 0.01,
    public dCutoff = 1,
  ) {}

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(v: number, tMs: number): number {
    if (this.x === null || tMs <= this.t) {
      if (this.x === null) {
        this.x = v;
        this.t = tMs;
      }
      return this.x;
    }
    const dt = (tMs - this.t) / 1000;
    this.t = tMs;
    const d = (v - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (d - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (v - this.x);
    return this.x;
  }

  reset(): void {
    this.x = null;
    this.dx = 0;
  }
}

/** One-Euro on a 2-D point. */
export class OneEuro2D {
  private fx: OneEuro;
  private fy: OneEuro;
  constructor(minCutoff = 1, beta = 0.01) {
    this.fx = new OneEuro(minCutoff, beta);
    this.fy = new OneEuro(minCutoff, beta);
  }
  set(minCutoff: number, beta: number): void {
    this.fx.minCutoff = this.fy.minCutoff = minCutoff;
    this.fx.beta = this.fy.beta = beta;
  }
  filter(p: Vec, tMs: number): Vec {
    return { x: this.fx.filter(p.x, tMs), y: this.fy.filter(p.y, tMs) };
  }
  reset(): void {
    this.fx.reset();
    this.fy.reset();
  }
}
