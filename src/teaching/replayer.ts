import Matter from 'matter-js';
import type { Thing } from '../core/types';
import type { ReplayBuffer } from './replay';

const { Body } = Matter;

/** Instant replay speed (spec 04 §2). */
export const REPLAY_SPEED = 0.25;

interface Saved {
  body: Matter.Body;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  av: number;
}

export interface ReplayHost {
  things(): Thing[];
  isPaused(): boolean;
  pause(): void;
  resume(): void;
}

/**
 * Plays the last N s of the replay buffer back by posing the live bodies, then puts every body back
 * exactly as it was (positions, angles, velocities): the live state is untouched by a replay.
 */
export class Replayer {
  active = false;
  /** Replay window in sim time. */
  t0 = 0;
  t1 = 0;
  /** Current replay sim time. */
  t = 0;
  speed = REPLAY_SPEED;
  private startReal = 0;
  private saved: Saved[] = [];
  private byKey = new Map<string, Matter.Body>();
  private wasPaused = false;
  onEnd: ((how: 'finished' | 'stopped') => void) | null = null;
  /** Scrubbing (paused, dragging through the buffer). */
  scrubbing = false;

  constructor(
    readonly buf: ReplayBuffer,
    readonly host: ReplayHost,
  ) {}

  private saveLive(): void {
    this.saved = [];
    this.byKey.clear();
    for (const th of this.host.things())
      th.bodies.forEach((b, i) => {
        if (b.isStatic) return;
        this.byKey.set(`${th.id}#${i}`, b);
        this.saved.push({
          body: b,
          x: b.position.x,
          y: b.position.y,
          angle: b.angle,
          vx: b.velocity.x,
          vy: b.velocity.y,
          av: b.angularVelocity,
        });
      });
  }

  private restoreLive(): void {
    for (const s of this.saved) {
      Body.setPosition(s.body, { x: s.x, y: s.y });
      Body.setAngle(s.body, s.angle);
      Body.setVelocity(s.body, { x: s.vx, y: s.vy });
      Body.setAngularVelocity(s.body, s.av);
    }
  }

  // ───── scrubber (spec 04 §2) ─────

  /** Begin scrubbing through the buffer (sim paused). */
  startScrub(): boolean {
    if (this.active) this.stop();
    if (this.buf.size < 2) return false;
    if (!this.scrubbing) {
      this.host.pause();
      this.saveLive();
      this.scrubbing = true;
      this.t = this.buf.lastTime;
    }
    return true;
  }

  /** Pose the bodies as they were at sim time t. */
  scrubTo(t: number): void {
    if (!this.scrubbing && !this.startScrub()) return;
    this.t = Math.max(this.buf.firstTime, Math.min(this.buf.lastTime, t));
    this.pose(this.t);
  }

  /** Leave the scrubber: back to the live state. */
  cancelScrub(): void {
    if (!this.scrubbing) return;
    this.restoreLive();
    this.saved = [];
    this.byKey.clear();
    this.scrubbing = false;
  }

  /**
   * Resume from the scrubbed moment: put the live state back (so the caller can snapshot it for undo),
   * then apply positions, angles and velocities (from neighbouring samples) at t and drop the future.
   * Returns the sim time resumed from.
   */
  resumeFromHere(beforeApply?: () => void): number | null {
    if (!this.scrubbing) return null;
    const t = this.t;
    const i = this.buf.indexAt(t);
    const frame = this.buf.frame(i);
    this.restoreLive();
    beforeApply?.();
    for (const smp of frame.bodies) {
      const b = this.byKey.get(smp.key);
      if (!b) continue;
      const v = this.buf.velocity(i, smp.key) ?? { vx: 0, vy: 0, av: 0 };
      Body.setPosition(b, { x: smp.x, y: smp.y });
      Body.setAngle(b, smp.angle);
      // Buffer velocities are px/s and rad/s; Matter wants per 1/60 s step.
      Body.setVelocity(b, { x: v.vx / 60, y: v.vy / 60 });
      Body.setAngularVelocity(b, v.av / 60);
    }
    this.buf.truncateAfter(frame.t);
    this.saved = [];
    this.byKey.clear();
    this.scrubbing = false;
    return frame.t;
  }

  /** Start replaying the last `seconds` (needs ≥ 2 frames). Returns false when there is nothing to show. */
  start(seconds: number, now: number, speed = REPLAY_SPEED): boolean {
    if (this.active) this.stop();
    if (this.buf.size < 2) return false;
    this.speed = speed;
    this.t1 = this.buf.lastTime;
    this.t0 = Math.max(this.buf.firstTime, this.t1 - seconds);
    this.t = this.t0;
    this.startReal = now;
    if (this.scrubbing) this.cancelScrub();
    this.saveLive();
    this.wasPaused = this.host.isPaused();
    this.host.pause();
    this.active = true;
    this.pose(this.t0);
    return true;
  }

  /** Advance playback (call every frame with real ms). */
  update(now: number): void {
    if (!this.active) return;
    this.t = this.t0 + ((now - this.startReal) / 1000) * this.speed;
    if (this.t >= this.t1) {
      this.finish('finished');
      return;
    }
    this.pose(this.t);
  }

  /** Index range [first, current] of buffer frames shown so far (for trails). */
  frames(): [number, number] {
    return [this.buf.indexAt(this.t0), this.buf.indexAt(this.t)];
  }

  private pose(t: number): void {
    const f = this.buf.frame(this.buf.indexAt(t));
    for (const s of f.bodies) {
      const b = this.byKey.get(s.key);
      if (!b) continue;
      Body.setPosition(b, { x: s.x, y: s.y });
      Body.setAngle(b, s.angle);
    }
  }

  /** Stop early (Esc, Q again, any press). Stays paused. */
  stop(): void {
    if (this.active) this.finish('stopped');
  }

  /** Whether the live sim should resume after a finished replay (setting) applies to the caller. */
  get resumeWanted(): boolean {
    return !this.wasPaused;
  }

  private finish(how: 'finished' | 'stopped'): void {
    this.restoreLive();
    this.saved = [];
    this.byKey.clear();
    this.active = false;
    this.onEnd?.(how);
  }
}
