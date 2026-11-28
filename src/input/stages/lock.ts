import type { Vec } from '../../core/types';
import { dist } from '../../core/math';
import type { GestureRecognizer, RecognizerStage } from '../gestureRecognizer';
import type { GestureEvent, HandFrame } from '../types';

interface Track {
  start: number;
  at: Vec;
  frames: number;
  palmFrames: number;
  /** After a toggle the hand must leave the pose before it can toggle again. */
  armed: boolean;
}

const isHandSource = (f: HandFrame) => f.source !== 'mouse' && f.source !== 'touch';
/** A pose must be seen in ≥ 80 % of the frames of its hold window (spec 02 §4.4). */
const MIN_FRACTION = 0.8;

/**
 * Gesture lock (spec 02 §4.1): open palm facing the camera, still (< 40 px), held 1000 ms → toggle.
 * 1.2 s cooldown after a toggle. While locked only lock toggles get through (camera/phone hands);
 * mouse and keyboard keep working.
 */
export class LockStage implements RecognizerStage {
  readonly name = 'lock';
  private tracks = new Map<string, Track>();
  private cooldownUntil = 0;
  /** Called when the lock changes (store, HUD, toast). */
  onChange: (locked: boolean, hand: string) => void = () => {};

  update(r: GestureRecognizer, frames: HandFrame[], now: number, out: GestureEvent[]): boolean {
    const s = r.settings;
    const seen = new Set<string>();
    if (!s.enabled.lock) {
      this.tracks.clear();
      return false;
    }
    const holdMs = s.lockHoldMs * s.holdMultiplier;
    for (const f of frames) {
      if (!isHandSource(f)) continue;
      seen.add(f.id);
      const palm = f.pose === 'palm' && f.palmFacing === true;
      let t = this.tracks.get(f.id);
      if (!t) {
        if (!palm) continue;
        t = { start: now, at: { ...f.cursor }, frames: 0, palmFrames: 0, armed: true };
        this.tracks.set(f.id, t);
      }
      if (!t.armed) {
        if (!palm) this.tracks.delete(f.id);
        continue;
      }
      t.frames++;
      if (palm) t.palmFrames++;
      const tooFar = dist(t.at, f.cursor) >= s.lockMovePx;
      const tooFew = t.frames >= 5 && t.palmFrames / t.frames < MIN_FRACTION;
      if (tooFar || tooFew) {
        if (palm)
          this.tracks.set(f.id, { start: now, at: { ...f.cursor }, frames: 1, palmFrames: 1, armed: true });
        else this.tracks.delete(f.id);
        continue;
      }
      if (now - t.start >= holdMs && now >= this.cooldownUntil) {
        r.locked = !r.locked;
        this.cooldownUntil = now + s.lockCooldownMs;
        t.armed = false;
        out.push({ kind: 'lockToggled', locked: r.locked, hand: f.id });
        this.onChange(r.locked, f.id);
      }
    }
    for (const id of [...this.tracks.keys()]) if (!seen.has(id)) this.tracks.delete(id);
    return false;
  }

  /** 0–1 hold progress for a hand (cursor ring). */
  progress(hand: string, now: number, r: GestureRecognizer): number {
    const t = this.tracks.get(hand);
    if (!t || !t.armed || now < this.cooldownUntil) return 0;
    return Math.min(1, (now - t.start) / (r.settings.lockHoldMs * r.settings.holdMultiplier));
  }

  /** Keyboard / UI toggle (L). Same cooldown rules don't apply to explicit toggles. */
  toggle(r: GestureRecognizer, hand = 'keyboard'): boolean {
    r.locked = !r.locked;
    this.onChange(r.locked, hand);
    return r.locked;
  }
}
