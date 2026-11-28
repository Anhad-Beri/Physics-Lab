import { STEP_MS } from './units';

export const TIME_SCALES = [1, 0.5, 0.25, 0.1] as const;
const MAX_STEPS_PER_FRAME = 4;

/**
 * Fixed-step simulation clock. Real time × timeScale accumulates; each consumed step is exactly
 * 1/60 s of simulation time, so slow motion never changes the step size.
 */
export class Clock {
  timeScale = 1;
  paused = false;
  /** Total sim time in seconds. */
  simTime = 0;
  steps = 0;
  private acc = 0;
  private pendingFrameSteps = 0;
  private stepsThisFrame = 0;

  /** Accumulate real elapsed time (ms). Clamped to 50 ms to survive tab switches. */
  advance(realDtMs: number): void {
    this.stepsThisFrame = 0;
    if (this.paused) return;
    const dt = Math.min(Math.max(realDtMs, 0), 50);
    this.acc += dt * this.timeScale;
    // Never let the backlog exceed what we can drain, so slow frames don't spiral.
    this.acc = Math.min(this.acc, STEP_MS * MAX_STEPS_PER_FRAME);
  }

  /** Returns true when a fixed step should run now (and books it). Max 4 per frame. */
  consumeStep(): boolean {
    if (this.stepsThisFrame >= MAX_STEPS_PER_FRAME) return false;
    if (this.pendingFrameSteps > 0) {
      this.pendingFrameSteps--;
      this.book();
      return true;
    }
    if (this.paused) return false;
    if (this.acc + 1e-9 >= STEP_MS) {
      this.acc -= STEP_MS;
      this.book();
      return true;
    }
    return false;
  }

  private book(): void {
    this.stepsThisFrame++;
    this.steps++;
    this.simTime = this.steps / 60;
  }

  /** Fraction of the next step accumulated (for render interpolation). */
  get alpha(): number {
    return this.acc / STEP_MS;
  }

  pause(): void {
    this.paused = true;
    this.acc = 0;
  }

  resume(): void {
    this.paused = false;
  }

  toggle(): boolean {
    if (this.paused) this.resume();
    else this.pause();
    return this.paused;
  }

  /** While paused, queue exactly one step. */
  frameStep(): void {
    if (this.paused) this.pendingFrameSteps++;
  }

  setTimeScale(s: number): void {
    this.timeScale = Math.max(0.01, Math.min(4, s));
  }

  /** Cycle 1 → 0.5 → 0.25 → 0.1 → 1. */
  cycleSlowMo(): number {
    const i = TIME_SCALES.findIndex((s) => Math.abs(s - this.timeScale) < 1e-6);
    this.setTimeScale(TIME_SCALES[(i + 1) % TIME_SCALES.length]);
    return this.timeScale;
  }

  reset(): void {
    this.simTime = 0;
    this.steps = 0;
    this.acc = 0;
    this.pendingFrameSteps = 0;
  }

  /** Restore sim time (e.g. replay resume). */
  setSteps(n: number): void {
    this.steps = n;
    this.simTime = n / 60;
  }
}
