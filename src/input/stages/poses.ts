import type { Vec } from '../../core/types';
import type { GestureRecognizer, RecognizerStage } from '../gestureRecognizer';
import type { GestureSettings } from '../gestureSettings';
import type { GestureEvent, HandFrame, Pose } from '../types';

/** Pose holds in priority order (spec 02 §4.4): the first that qualifies fires. */
export const HOLD_POSES = ['fist', 'thumbsUp', 'peace', 'callMe', 'point'] as const;
export type HoldPose = (typeof HOLD_POSES)[number];

/** Icons for the hold progress ring. */
export const POSE_ICONS: Record<HoldPose, string> = {
  fist: '✊',
  thumbsUp: '👍',
  peace: '✌️',
  callMe: '🤙',
  point: '☝️',
};

/** A pose must be the classified pose in ≥ 80 % of the frames of its hold window. */
export const MIN_FRACTION = 0.8;
/** A fired pose re-arms once its share of the recent window drops below this. */
export const REARM_FRACTION = 0.5;

interface Sample {
  t: number;
  pose: Pose;
  at: Vec;
}

interface Track {
  samples: Sample[];
  /** Active palm sweep: last emitted point. */
  sweep: Vec | null;
  /** Flick strokes: counter and last fast frame. */
  flickStroke: number;
  flickAt: number;
  cooldownUntil: number;
  /** Poses that fired and must be released before they can fire again. */
  disarmed: Set<HoldPose>;
}

export function holdMsFor(pose: HoldPose, s: GestureSettings): number {
  return (pose === 'point' ? s.pointHoldMs : s.poseHoldMs) * s.holdMultiplier;
}

/** A point is "moving" when the cursor travelled > MOVING_PX over the last MOVE_WINDOW_MS. */
export const MOVING_PX = 10;
export const MOVE_WINDOW_MS = 120;

/** Peace swipes must cover the distance within this time (spec 02 §4.4). */
export const SWIPE_MS = 500;

/** Net displacement of a mostly-`pose` run over the last `ms` (null if the pose isn't dominant). */
function swipeOf(samples: Sample[], pose: Pose, now: number, ms: number): { dx: number; dy: number } | null {
  const w = samples.filter((s) => s.t >= now - ms);
  if (w.length < 4) return null;
  const hit = w.filter((s) => s.pose === pose);
  if (hit.length / w.length < MIN_FRACTION) return null;
  const a = hit[0].at;
  const b = hit[hit.length - 1].at;
  return { dx: b.x - a.x, dy: b.y - a.y };
}

/** Flick speed is measured over this window ('flick' fires on every fast pointing frame). */
export const FLICK_WINDOW_MS = 100;
/** Fast frames closer than this belong to the same flick stroke. */
export const FLICK_GAP_MS = 150;

/**
 * Fingertip velocity (px/s) over the last `ms`, using only samples where the position changed (a 30 fps
 * camera read at 60 Hz repeats frames; repeats would make the speed jitter). Null when it can't tell.
 */
export function fingerVelocity(samples: readonly Sample[], ms: number): Vec | null {
  const distinct: Sample[] = [];
  for (const s of samples) {
    const p = distinct[distinct.length - 1];
    if (!p || p.at.x !== s.at.x || p.at.y !== s.at.y) distinct.push(s);
  }
  const last = distinct[distinct.length - 1];
  if (!last || distinct.length < 2) return null;
  const back = distinct.find((s) => s.t >= last.t - ms) ?? distinct[0];
  const dt = (last.t - back.t) / 1000;
  if (dt <= 0) {
    const prev = distinct[distinct.length - 2];
    const d2 = (last.t - prev.t) / 1000;
    return d2 > 0 ? { x: (last.at.x - prev.at.x) / d2, y: (last.at.y - prev.at.y) / d2 } : null;
  }
  return { x: (last.at.x - back.at.x) / dt, y: (last.at.y - back.at.y) / dt };
}

/** Palm sweep speed is measured over this window. */
export const SWEEP_WINDOW_MS = 120;

/** Half the palm width (index MCP ↔ pinky MCP), at least 40 px (spec 03 §11). */
export function palmRadius(f: HandFrame): number {
  const lm = f.landmarks;
  if (!lm || lm.length < 18) return 60;
  return Math.max(40, Math.hypot(lm[5].x - lm[17].x, lm[5].y - lm[17].y) / 2 + 20);
}

const isHandSource = (f: HandFrame) => f.source !== 'mouse' && f.source !== 'touch';

/** Stats of `pose` over the window [now − ms, now]. */
function windowStats(samples: Sample[], pose: Pose, now: number, ms: number) {
  const from = now - ms;
  let n = 0;
  let hit = 0;
  let first: Sample | null = null;
  let maxMove = 0;
  for (const s of samples) {
    if (s.t < from) continue;
    n++;
    if (s.pose === pose) hit++;
    if (!first) first = s;
    else maxMove = Math.max(maxMove, Math.hypot(s.at.x - first.at.x, s.at.y - first.at.y));
  }
  // The window counts as covered once the oldest sample in the buffer reaches back to its start.
  const covered = samples.length > 0 && samples[0].t <= from + 1e-6;
  return { n, fraction: n ? hit / n : 0, maxMove, covered, first };
}

/**
 * Pose-hold state machine (spec 02 §4.4), per hand:
 * - only camera / fake hands, only while not pinching, never while gesture-locked;
 * - a pose fires when it is ≥ 80 % of the frames over its hold window (pose hold × settings
 *   multiplier) and the cursor moved < poseMovePx; disabled poses never fire;
 * - after any pose fires the hand has a cooldown (poseCooldownMs), and that pose must be released
 *   (share < 50 %) before it can fire again, so holding a fist toggles pause once.
 */
export class PoseStage implements RecognizerStage {
  readonly name = 'poses';
  private tracks = new Map<string, Track>();
  /** How much history to keep (longest hold window + margin). */
  private keepMs = 0;

  update(r: GestureRecognizer, frames: HandFrame[], now: number, out: GestureEvent[]): void {
    const s = r.settings;
    this.keepMs = Math.max(...HOLD_POSES.map((p) => holdMsFor(p, s))) + 200;
    const seen = new Set<string>();
    for (const f of frames) {
      if (!isHandSource(f)) continue;
      seen.add(f.id);
      let t = this.tracks.get(f.id);
      if (!t) {
        t = {
          samples: [],
          cooldownUntil: 0,
          disarmed: new Set(),
          sweep: null,
          flickStroke: 0,
          flickAt: -Infinity,
        };
        this.tracks.set(f.id, t);
      }
      const pinching = !!r.hands.get(f.id)?.pinching;
      // Pinching (or locked) breaks every hold: start the window again afterwards.
      if (pinching || r.locked) {
        this.endSweep(f.id, t, out);
        t.samples = [];
        continue;
      }
      t.samples.push({ t: now, pose: f.pose ?? 'none', at: { ...f.cursor } });
      while (t.samples.length && t.samples[0].t < now - this.keepMs) t.samples.shift();
      // Pointing: a 'point' event every frame (laser trail when moving, spec 03 §4).
      if (f.pose === 'point' && s.enabled.point) {
        const back = t.samples.find((x) => x.t >= now - MOVE_WINDOW_MS) ?? t.samples[0];
        const moving = Math.hypot(f.cursor.x - back.at.x, f.cursor.y - back.at.y) > MOVING_PX;
        out.push({ kind: 'point', hand: f.id, at: { ...f.cursor }, moving });
        // Flick (spec 02 §4.5): while the fingertip is faster than flickSpeed → 'flick' (velocity px/s).
        if (s.enabled.flick) {
          const vel = fingerVelocity(t.samples, FLICK_WINDOW_MS);
          if (vel && Math.hypot(vel.x, vel.y) > s.flickSpeed) {
            if (now - t.flickAt > FLICK_GAP_MS) t.flickStroke++;
            t.flickAt = now;
            out.push({ kind: 'flick', hand: f.id, at: { ...f.cursor }, vel, stroke: t.flickStroke });
          }
        }
      }
      this.palmSweep(r, f, t, now, out);
      // Re-arm released poses.
      for (const p of [...t.disarmed]) {
        const w = windowStats(t.samples, p, now, Math.min(300, holdMsFor(p, s)));
        if (w.fraction < REARM_FRACTION) t.disarmed.delete(p);
      }
      if (now < t.cooldownUntil) continue;
      // Peace swipe: peace moving > peaceSwipePx sideways within 500 ms (left → previous).
      if (s.enabled.peace && !t.disarmed.has('peace')) {
        const sw = swipeOf(t.samples, 'peace', now, SWIPE_MS);
        if (sw && Math.abs(sw.dx) > s.peaceSwipePx && Math.abs(sw.dy) < Math.abs(sw.dx) * 0.6) {
          out.push({
            kind: 'poseSwipe',
            hand: f.id,
            pose: 'peace',
            dir: sw.dx < 0 ? 'left' : 'right',
            at: { ...f.cursor },
          });
          t.cooldownUntil = now + s.poseCooldownMs;
          t.disarmed.add('peace');
          t.samples = t.samples.slice(-1);
          continue;
        }
      }
      for (const p of HOLD_POSES) {
        if (!s.enabled[p] || t.disarmed.has(p)) continue;
        const w = windowStats(t.samples, p, now, holdMsFor(p, s));
        if (!w.covered || w.n < 3 || w.fraction < MIN_FRACTION || w.maxMove >= s.poseMovePx) continue;
        out.push({ kind: 'poseHold', hand: f.id, pose: p, at: { ...f.cursor } });
        t.cooldownUntil = now + s.poseCooldownMs;
        t.disarmed.add(p);
        t.samples = t.samples.slice(-1);
        break;
      }
    }
    for (const [id, t] of [...this.tracks]) {
      if (seen.has(id)) continue;
      this.endSweep(id, t, out);
      this.tracks.delete(id);
    }
  }

  /**
   * The pose currently building up on a hand and its 0–1 progress (cursor ring), or null.
   * Progress is time held so far over the hold window, while the pose is dominant and still.
   */
  progress(
    hand: string,
    now: number,
    r: GestureRecognizer,
  ): { pose: HoldPose; p: number; icon: string } | null {
    const t = this.tracks.get(hand);
    if (!t || !t.samples.length || now < t.cooldownUntil || r.locked) return null;
    const s = r.settings;
    const last = t.samples[t.samples.length - 1].pose;
    const pose = HOLD_POSES.find((p) => p === last);
    if (!pose || !s.enabled[pose] || t.disarmed.has(pose)) return null;
    // Length of the current run of (mostly) this pose.
    const ms = holdMsFor(pose, s);
    let start = now;
    for (let i = t.samples.length - 1; i >= 0; i--) {
      const sm = t.samples[i];
      if (sm.pose !== pose) {
        const w = windowStats(t.samples.slice(0, i + 1), pose, sm.t, 250);
        if (w.fraction < MIN_FRACTION) break;
      }
      start = sm.t;
    }
    const w = windowStats(t.samples, pose, now, Math.max(1, now - start));
    if (w.maxMove >= s.poseMovePx) return null;
    return { pose, p: Math.min(1, (now - start) / ms), icon: POSE_ICONS[pose] };
  }

  /** Erasing with any palm orientation (the eraser tool is active); else only palm facing away. */
  palmAnyFacing: () => boolean = () => false;

  private palmSweep(r: GestureRecognizer, f: HandFrame, t: Track, now: number, out: GestureEvent[]) {
    const s = r.settings;
    const palm = s.enabled.palmSwipe && f.pose === 'palm' && (f.palmFacing === false || this.palmAnyFacing());
    if (!palm) return this.endSweep(f.id, t, out);
    const back = t.samples.find((x) => x.t >= now - SWEEP_WINDOW_MS) ?? t.samples[0];
    const dt = (now - back.t) / 1000;
    const speed = dt > 0 ? Math.hypot(f.cursor.x - back.at.x, f.cursor.y - back.at.y) / dt : 0;
    if (!t.sweep) {
      if (speed <= s.palmSwipeSpeed || dt < SWEEP_WINDOW_MS / 2000) return;
      t.sweep = { ...back.at };
    } else if (speed < s.palmSwipeSpeed * 0.5) {
      return this.endSweep(f.id, t, out);
    }
    out.push({ kind: 'palmSwipe', hand: f.id, path: [t.sweep, { ...f.cursor }], r: palmRadius(f) });
    t.sweep = { ...f.cursor };
  }

  private endSweep(hand: string, t: Track, out: GestureEvent[]) {
    if (!t.sweep) return;
    out.push({ kind: 'palmSwipe', hand, path: [t.sweep], done: true });
    t.sweep = null;
  }

  reset(): void {
    this.tracks.clear();
  }
}
