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
        t = { samples: [], cooldownUntil: 0, disarmed: new Set() };
        this.tracks.set(f.id, t);
      }
      const pinching = !!r.hands.get(f.id)?.pinching;
      // Pinching (or locked) breaks every hold: start the window again afterwards.
      if (pinching || r.locked) {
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
      }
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
    for (const id of [...this.tracks.keys()]) if (!seen.has(id)) this.tracks.delete(id);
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

  reset(): void {
    this.tracks.clear();
  }
}
