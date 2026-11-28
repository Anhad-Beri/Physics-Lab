import type { Vec, Vec3 } from '../core/types';
import { clamp } from '../core/math';
import type { Pose, PoseScores } from './types';

// Landmark indices (MediaPipe): 0 wrist; thumb 1–4; index 5–8; middle 9–12; ring 13–16; pinky 17–20.
export const WRIST = 0;
export const THUMB = [1, 2, 3, 4] as const;
export const FINGERS = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
} as const;
export type FingerName = keyof typeof FINGERS;
export type FingerState = 'extended' | 'curled' | 'uncertain';

const d2 = (a: Vec3 | Vec, b: Vec3 | Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

export interface HandFeatures {
  palm: number;
  pinchRatio: number;
  fingers: Record<FingerName, FingerState>;
  thumbExtended: boolean;
  thumbUp: boolean;
  /** Index–middle tip distance / palm. */
  vSpread: number;
  /** Sign of z of cross(5−0, 17−0): + or − depending on handedness and facing. */
  palmNormalZ: number;
}

/** Hand features (spec 02 §2). Landmarks in stage px (x, y) with z in comparable units. */
export function handFeatures(lm: Vec3[]): HandFeatures {
  const w = lm[WRIST];
  const palm = Math.max(1e-6, d2(lm[0], lm[9]));
  const fingers = {} as Record<FingerName, FingerState>;
  for (const name of Object.keys(FINGERS) as FingerName[]) {
    const [mcp, pip, , tip] = FINGERS[name];
    const tipW = d2(lm[tip], w);
    const pipW = d2(lm[pip], w);
    if (tipW > 1.15 * pipW && d2(lm[tip], lm[mcp]) > 0.55 * palm) fingers[name] = 'extended';
    else if (tipW < 1.0 * pipW) fingers[name] = 'curled';
    else fingers[name] = 'uncertain';
  }
  // Thumb: angle between (2→4) and (0→5) > 35° and dist(4, 5) > 0.5·palm.
  const t = { x: lm[4].x - lm[2].x, y: lm[4].y - lm[2].y };
  const r = { x: lm[5].x - lm[0].x, y: lm[5].y - lm[0].y };
  const cos = (t.x * r.x + t.y * r.y) / (Math.hypot(t.x, t.y) * Math.hypot(r.x, r.y) || 1);
  const ang = (Math.acos(clamp(cos, -1, 1)) * 180) / Math.PI;
  const thumbExtended = ang > 35 && d2(lm[4], lm[5]) > 0.5 * palm;
  const thumbUp = thumbExtended && lm[4].y < lm[2].y - 0.5 * palm;
  const a = { x: lm[5].x - w.x, y: lm[5].y - w.y };
  const b = { x: lm[17].x - w.x, y: lm[17].y - w.y };
  return {
    palm,
    pinchRatio: d2(lm[4], lm[8]) / palm,
    fingers,
    thumbExtended,
    thumbUp,
    vSpread: d2(lm[8], lm[12]) / palm,
    palmNormalZ: a.x * b.y - a.y * b.x,
  };
}

/** Cursor = lerp(pinch midpoint (4, 8), index tip 8, w), w = clamp((pinchRatio − 0.35)/0.45, 0, 1). */
export function handCursor(lm: Vec3[], pinchRatio: number): Vec {
  const mid = { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 };
  const w = clamp((pinchRatio - 0.35) / 0.45, 0, 1);
  return { x: mid.x + (lm[8].x - mid.x) * w, y: mid.y + (lm[8].y - mid.y) * w };
}

/**
 * Is the palm facing the camera? With thumb on the screen-left for a right hand (mirrored preview),
 * cross(5−0, 17−0) > 0 when the palm faces the camera. Real cameras may differ, so the sign is calibrated
 * in onboarding (T038) and stored in settings.
 */
export function palmFacing(f: HandFeatures, handedness: 'Left' | 'Right' | undefined, sign = 1): boolean {
  const h = handedness === 'Left' ? -1 : 1;
  return f.palmNormalZ * h * sign > 0;
}

export interface PoseOptions {
  pinchOn: number;
  pinchOff: number;
  /** Was pinching on the previous frame (hysteresis). */
  wasPinching?: boolean;
}

/** Pose scores 0–1 (spec 02 §3); pick the best above 0.7 (else 'none'). */
export function classifyPose(
  f: HandFeatures,
  o: PoseOptions = { pinchOn: 0.28, pinchOff: 0.42 },
): { pose: Pose; scores: PoseScores } {
  const ext = (n: FingerName) => f.fingers[n] === 'extended';
  const cur = (n: FingerName) => f.fingers[n] === 'curled';
  const all4 = (p: (n: FingerName) => boolean) => p('index') && p('middle') && p('ring') && p('pinky');
  const pinching = o.wasPinching ? f.pinchRatio < o.pinchOff : f.pinchRatio < o.pinchOn;
  const s: PoseScores = {
    pinch: pinching ? 1 : 0,
    point: ext('index') && cur('middle') && cur('ring') && cur('pinky') && !pinching ? 1 : 0,
    palm: all4(ext) && f.thumbExtended ? 1 : 0,
    fist: all4(cur) && !f.thumbExtended && f.pinchRatio > 0.35 ? 1 : 0,
    thumbsUp: f.thumbUp && all4(cur) ? 1 : 0,
    peace:
      ext('index') && ext('middle') && cur('ring') && cur('pinky') && f.vSpread > 0.25 && !pinching ? 1 : 0,
    callMe: f.thumbExtended && ext('pinky') && cur('index') && cur('middle') && cur('ring') ? 1 : 0,
  };
  // Pinch wins over everything (it's the primary interaction); thumbsUp beats fist.
  const order: Pose[] = ['pinch', 'thumbsUp', 'callMe', 'peace', 'point', 'palm', 'fist'];
  for (const p of order) if ((s[p] ?? 0) >= 0.7) return { pose: p, scores: s };
  return { pose: 'none', scores: s };
}
