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

  constructor(
    readonly buf: ReplayBuffer,
    readonly host: ReplayHost,
  ) {}

  /** Start replaying the last `seconds` (needs ≥ 2 frames). Returns false when there is nothing to show. */
  start(seconds: number, now: number, speed = REPLAY_SPEED): boolean {
    if (this.active) this.stop();
    if (this.buf.size < 2) return false;
    this.speed = speed;
    this.t1 = this.buf.lastTime;
    this.t0 = Math.max(this.buf.firstTime, this.t1 - seconds);
    this.t = this.t0;
    this.startReal = now;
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
    for (const s of this.saved) {
      Body.setPosition(s.body, { x: s.x, y: s.y });
      Body.setAngle(s.body, s.angle);
      Body.setVelocity(s.body, { x: s.vx, y: s.vy });
      Body.setAngularVelocity(s.body, s.av);
    }
    this.saved = [];
    this.byKey.clear();
    this.active = false;
    this.onEnd?.(how);
  }
}
