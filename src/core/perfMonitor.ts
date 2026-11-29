export type PerfMode = 'auto' | 'on' | 'off';

export interface PerfEnv {
  cores?: number;
  ua?: string;
}

/** Low-end hardware heuristic (spec 09 §4): ≤ 4 cores or a Chromebook. */
export function lowEndDevice(env: PerfEnv): boolean {
  if (env.cores !== undefined && env.cores > 0 && env.cores <= 4) return true;
  return /\bCrOS\b/.test(env.ua ?? '');
}

/** What performance mode changes (spec 09 §4). */
export interface PerfCaps {
  /** Min ms between hand detections (15 fps when on). */
  detectIntervalMs: number;
  /** Hand cap (1 when on unless a two-hand interaction is needed). */
  maxHands: 1 | 2;
  dprCap: number;
  /** Run segmentation every Nth frame (0 = off). */
  segmentationEvery: number;
  segmentationSize: number;
  trailPoints: number;
  strobeImages: number;
  waveCellPx: number;
  gasParticles: number;
  recordingPreset: '720p' | null;
}

export function perfCaps(on: boolean, maxHands: 1 | 2 = 2): PerfCaps {
  return on
    ? {
        detectIntervalMs: 1000 / 15,
        maxHands: 1,
        dprCap: 1,
        segmentationEvery: 2,
        segmentationSize: 160,
        trailPoints: 90,
        strobeImages: 8,
        waveCellPx: 8,
        gasParticles: 120,
        recordingPreset: '720p',
      }
    : {
        detectIntervalMs: 0,
        maxHands,
        dprCap: 2,
        segmentationEvery: 1,
        segmentationSize: 256,
        trailPoints: 300,
        strobeImages: 20,
        waveCellPx: 4,
        gasParticles: 400,
        recordingPreset: null,
      };
}

export interface PerfMonitorOpts {
  /** Turn on when the average frame time stays above this… */
  slowMs: number;
  /** …for this long. */
  slowWindowMs: number;
  /** Auto turns off again after the average stays below this… */
  fastMs: number;
  /** …for this long (long, to avoid flapping: the mode itself makes frames faster). */
  fastWindowMs: number;
}

const DEFAULTS: PerfMonitorOpts = { slowMs: 20, slowWindowMs: 3000, fastMs: 12, fastWindowMs: 15000 };

/**
 * Performance mode decision (spec 09 §4). `on`/`off` are forced; `auto` turns on for low-end devices or
 * when the average frame time > 20 ms for 3 s, and back off after 15 s of fast frames (not on low-end).
 */
export class PerfMonitor {
  mode: PerfMode = 'auto';
  active = false;
  reason: 'forced' | 'device' | 'slow' | null = null;
  readonly opts: PerfMonitorOpts;
  private avg = 16.7;
  private slowSince: number | null = null;
  private fastSince: number | null = null;
  private lowEnd: boolean;
  /** Called when `active` changes. */
  onChange: (active: boolean, reason: PerfMonitor['reason']) => void = () => {};

  constructor(env: PerfEnv = {}, opts: Partial<PerfMonitorOpts> = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    this.lowEnd = lowEndDevice(env);
  }

  setMode(m: PerfMode, now = 0): void {
    this.mode = m;
    this.slowSince = this.fastSince = null;
    if (m === 'on') this.set(true, 'forced');
    else if (m === 'off') this.set(false, null);
    else if (this.lowEnd) this.set(true, 'device');
    else this.evaluate(now);
  }

  /** Feed one frame's duration (ms between frames). Returns whether perf mode is active. */
  sample(now: number, frameMs: number): boolean {
    // Ignore huge gaps (tab in background) so one hitch doesn't flip the mode.
    const ms = Math.min(frameMs, 250);
    this.avg = this.avg * 0.9 + ms * 0.1;
    if (this.mode === 'auto' && !this.lowEnd) this.evaluate(now);
    return this.active;
  }

  get averageMs(): number {
    return this.avg;
  }

  private evaluate(now: number): void {
    const o = this.opts;
    if (this.avg > o.slowMs) {
      this.fastSince = null;
      this.slowSince ??= now;
      if (!this.active && now - this.slowSince >= o.slowWindowMs) this.set(true, 'slow');
    } else if (this.avg < o.fastMs) {
      this.slowSince = null;
      this.fastSince ??= now;
      if (this.active && now - this.fastSince >= o.fastWindowMs) this.set(false, null);
    } else {
      this.slowSince = this.fastSince = null;
    }
  }

  private set(active: boolean, reason: PerfMonitor['reason']): void {
    const changed = active !== this.active;
    this.active = active;
    this.reason = reason;
    if (changed) this.onChange(active, reason);
  }
}
