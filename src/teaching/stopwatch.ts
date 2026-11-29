/**
 * Stopwatch on simulation time (spec 04 §9): slow-mo and pause never distort what it reads, so an
 * auto-timed drop gives the physical √(2h/g).
 */
export class Stopwatch {
  running = false;
  /** Accumulated time before the current run (s). */
  private acc = 0;
  /** Sim time when the current run started. */
  private t0 = 0;
  laps: number[] = [];

  start(now: number): void {
    if (this.running) return;
    this.t0 = now;
    this.running = true;
  }

  stop(now: number): void {
    if (!this.running) return;
    this.acc += Math.max(0, now - this.t0);
    this.running = false;
  }

  toggle(now: number): void {
    if (this.running) this.stop(now);
    else this.start(now);
  }

  reset(): void {
    this.running = false;
    this.acc = 0;
    this.laps = [];
  }

  /** Record a lap (split) at the current reading. */
  lap(now: number): number {
    const v = this.read(now);
    this.laps.push(v);
    return v;
  }

  read(now: number): number {
    return this.acc + (this.running ? Math.max(0, now - this.t0) : 0);
  }
}

/** mm:ss.cc */
export function fmtStopwatch(s: number): string {
  const cs = Math.floor(Math.max(0, s) * 100 + 1e-6);
  const m = Math.floor(cs / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/**
 * When, within the step that just ran, a falling body actually reached the ground:
 * back off by penetration / speed (positions are at the end of the step).
 */
export function contactTime(
  stepEnd: number,
  penetrationPx: number,
  vyPxPerStep: number,
  dt = 1 / 60,
): number {
  if (vyPxPerStep <= 1e-9 || penetrationPx <= 0) return stepEnd;
  const back = Math.min(1, penetrationPx / vyPxPerStep) * dt;
  return stepEnd - back;
}
