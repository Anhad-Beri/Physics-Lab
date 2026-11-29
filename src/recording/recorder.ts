import type { RecorderState } from '../core/store';

/** Output choices (from preflight). */
export interface RecordOptions {
  preset: '480p' | '720p' | '1080p' | 'vertical';
  layout: 'full' | 'board' | 'side' | 'teacher' | 'vertical';
  captions: boolean;
  countdown: 0 | 3 | 5;
}

export interface RecordingResult {
  blob: Blob | null;
  mime: string;
  /** Recorded time, pauses excluded. */
  durationMs: number;
  size: number;
}

/** The encoding side (T034: WebCodecs → MP4; fallback MediaRecorder). Timestamps exclude pauses. */
export interface RecordPipeline {
  start(opts: RecordOptions): Promise<void>;
  pause(): void;
  resume(): void;
  /** Flush and finish; returns the file. */
  stop(): Promise<{ blob: Blob | null; mime: string }>;
  /** Discard everything (cancel / re-record). */
  abort(): void;
}

/** A pipeline that records nothing (until the encoder exists, and in unit tests). */
export class NullPipeline implements RecordPipeline {
  async start(): Promise<void> {}
  pause(): void {}
  resume(): void {}
  async stop() {
    return { blob: null, mime: 'video/mp4' };
  }
  abort(): void {}
}

export interface RecorderDeps {
  pipeline: () => RecordPipeline;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (h: unknown) => void;
}

const TRANSITIONS: Record<RecorderState, RecorderState[]> = {
  // idle → review: a recovered recording (crash safety).
  idle: ['preflight', 'countdown', 'recording', 'review'],
  preflight: ['idle', 'countdown', 'recording'],
  countdown: ['idle', 'recording'],
  recording: ['paused', 'finalizing', 'idle'],
  paused: ['recording', 'finalizing', 'idle'],
  finalizing: ['review', 'idle'],
  review: ['idle', 'countdown', 'recording'],
};

/**
 * Recorder state machine (spec 06 §1):
 * idle → preflight → countdown → recording ⇄ paused → finalizing → review → idle.
 * Elapsed time counts only recording time (pauses and the countdown are excluded).
 */
export class Recorder {
  state: RecorderState = 'idle';
  options: RecordOptions | null = null;
  result: RecordingResult | null = null;
  /** Remaining countdown number shown on the overlay (3, 2, 1), or 0. */
  countdownLeft = 0;
  error: string | null = null;
  private pipe: RecordPipeline | null = null;
  private activeMs = 0;
  private runSince: number | null = null;
  private timer: unknown = null;
  onState: (state: RecorderState, prev: RecorderState) => void = () => {};
  onCountdown: (n: number) => void = () => {};

  constructor(private deps: RecorderDeps) {}

  /** Recorded time so far (ms), pauses excluded. */
  get elapsedMs(): number {
    return this.activeMs + (this.runSince !== null ? this.deps.now() - this.runSince : 0);
  }

  get busy(): boolean {
    return (
      this.state === 'countdown' ||
      this.state === 'recording' ||
      this.state === 'paused' ||
      this.state === 'finalizing'
    );
  }

  can(to: RecorderState): boolean {
    return TRANSITIONS[this.state].includes(to);
  }

  private go(to: RecorderState): void {
    if (!this.can(to)) throw new Error(`recorder: ${this.state} → ${to} not allowed`);
    const prev = this.state;
    this.state = to;
    this.onState(to, prev);
  }

  preflight(): boolean {
    if (!this.can('preflight')) return false;
    this.go('preflight');
    return true;
  }

  cancelPreflight(): void {
    if (this.state === 'preflight') this.go('idle');
  }

  /** Start (after preflight): countdown if > 0, then recording. */
  begin(opts: RecordOptions): boolean {
    if (this.busy) return false;
    this.options = opts;
    this.result = null;
    this.error = null;
    if (opts.countdown > 0) {
      this.go('countdown');
      this.countdownLeft = opts.countdown;
      this.onCountdown(this.countdownLeft);
      const tick = () => {
        if (this.state !== 'countdown') return;
        this.countdownLeft--;
        if (this.countdownLeft <= 0) {
          this.timer = null;
          this.onCountdown(0);
          void this.startRecording();
        } else {
          this.onCountdown(this.countdownLeft);
          this.timer = this.deps.setTimer(tick, 1000);
        }
      };
      this.timer = this.deps.setTimer(tick, 1000);
    } else void this.startRecording();
    return true;
  }

  private async startRecording(): Promise<void> {
    this.go('recording');
    this.activeMs = 0;
    this.runSince = this.deps.now();
    this.pipe = this.deps.pipeline();
    try {
      await this.pipe.start(this.options!);
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
      this.pipe = null;
      this.runSince = null;
      if (this.state === 'recording' || this.state === 'paused') this.go('idle');
    }
  }

  /** Cancel a running countdown (Esc / record key again). */
  cancelCountdown(): void {
    if (this.state !== 'countdown') return;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    this.countdownLeft = 0;
    this.onCountdown(0);
    this.go('idle');
  }

  pause(): boolean {
    if (this.state !== 'recording') return false;
    this.activeMs = this.elapsedMs;
    this.runSince = null;
    this.pipe?.pause();
    this.go('paused');
    return true;
  }

  resume(): boolean {
    if (this.state !== 'paused') return false;
    this.runSince = this.deps.now();
    this.pipe?.resume();
    this.go('recording');
    return true;
  }

  togglePause(): boolean {
    return this.state === 'paused' ? this.resume() : this.pause();
  }

  /** Stop → finalizing → review. */
  async stop(): Promise<RecordingResult | null> {
    if (this.state !== 'recording' && this.state !== 'paused') return null;
    const durationMs = this.elapsedMs;
    this.activeMs = durationMs;
    this.runSince = null;
    this.go('finalizing');
    let out: { blob: Blob | null; mime: string } = { blob: null, mime: 'video/mp4' };
    try {
      out = (await this.pipe?.stop()) ?? out;
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    }
    this.pipe = null;
    this.result = { blob: out.blob, mime: out.mime, durationMs, size: out.blob?.size ?? 0 };
    this.go('review');
    return this.result;
  }

  /** Show a recovered take (crash recovery) in review. */
  recovered(result: RecordingResult): boolean {
    if (this.state !== 'idle') return false;
    this.result = result;
    this.activeMs = result.durationMs;
    this.go('review');
    return true;
  }

  /** Swap the take under review for an edited one (trim). */
  replaceResult(result: RecordingResult): boolean {
    if (this.state !== 'review') return false;
    this.result = result;
    this.activeMs = result.durationMs;
    this.onState('review', 'review');
    return true;
  }

  /** Leave review (Back to lesson) or discard a take. */
  close(): void {
    if (this.state === 'review') this.go('idle');
  }

  /** Throw the current take away (recording/paused → idle, review → idle). */
  discard(): void {
    if (this.state === 'recording' || this.state === 'paused') {
      this.pipe?.abort();
      this.pipe = null;
      this.runSince = null;
      this.go('idle');
    } else if (this.state === 'review') this.go('idle');
    else if (this.state === 'countdown') this.cancelCountdown();
    this.result = null;
    this.activeMs = 0;
  }

  /** The record key/button: start flow when idle, stop when recording, cancel a countdown. */
  toggleAction(): 'start' | 'stop' | 'cancel' | 'none' {
    if (this.state === 'recording' || this.state === 'paused') return 'stop';
    if (this.state === 'countdown') return 'cancel';
    if (this.state === 'idle' || this.state === 'review' || this.state === 'preflight') return 'start';
    return 'none';
  }
}
