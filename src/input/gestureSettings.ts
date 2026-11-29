/** Gesture thresholds (spec 02). Persisted under settings.gestures (T025); all adjustable. */
export interface GestureSettings {
  pinchOn: number;
  /** pinchOff = pinchOn + pinchHysteresis */
  pinchHysteresis: number;
  tapMs: number;
  tapMovePx: number;
  holdMs: number;
  holdMovePx: number;
  /** Camera hand slot grace period after the last detection. */
  graceMs: number;
  twoHandWindowMs: number;
  dwellMs: number;
  /** Multiplier for all pose hold times (slider). */
  holdMultiplier: number;
  poseHoldMs: number;
  pointHoldMs: number;
  lockHoldMs: number;
  lockCooldownMs: number;
  poseCooldownMs: number;
  poseMovePx: number;
  lockMovePx: number;
  peaceSwipePx: number;
  palmSwipeSpeed: number;
  flickSpeed: number;
  emaIdle: number;
  emaGrab: number;
  oneEuro: boolean;
  /** One-Euro parameters (Hz, per px/s). */
  euroMinCutoff: number;
  euroBeta: number;
  enabled: Record<
    'lock' | 'fist' | 'thumbsUp' | 'peace' | 'callMe' | 'point' | 'palmSwipe' | 'flick' | 'twoHand' | 'laser',
    boolean
  >;
}

export const DEFAULT_GESTURES: GestureSettings = {
  pinchOn: 0.28,
  pinchHysteresis: 0.14,
  tapMs: 300,
  tapMovePx: 18,
  holdMs: 550,
  holdMovePx: 28,
  graceMs: 250,
  twoHandWindowMs: 400,
  dwellMs: 900,
  holdMultiplier: 1,
  poseHoldMs: 400,
  pointHoldMs: 600,
  lockHoldMs: 1000,
  lockCooldownMs: 1200,
  poseCooldownMs: 600,
  poseMovePx: 60,
  lockMovePx: 40,
  peaceSwipePx: 250,
  palmSwipeSpeed: 600,
  flickSpeed: 1500,
  emaIdle: 0.45,
  emaGrab: 0.6,
  oneEuro: true,
  euroMinCutoff: 1,
  euroBeta: 0.01,
  enabled: {
    lock: true,
    fist: true,
    thumbsUp: true,
    peace: true,
    callMe: true,
    point: true,
    palmSwipe: true,
    flick: false,
    twoHand: true,
    laser: false,
  },
};

export function cloneGestures(g: GestureSettings = DEFAULT_GESTURES): GestureSettings {
  return { ...g, enabled: { ...g.enabled } };
}
