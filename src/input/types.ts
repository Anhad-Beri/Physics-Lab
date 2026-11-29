import type { Vec, Vec3 } from '../core/types';

export type HandSourceKind = 'camera' | 'mouse' | 'fake' | 'touch';
export type Pose = 'none' | 'pinch' | 'point' | 'palm' | 'fist' | 'thumbsUp' | 'peace' | 'callMe';
export type PoseScores = Partial<Record<Pose, number>>;

export interface HandFrame {
  /** Stable per source+slot, e.g. 'mouse', 'cam0', 'fake1'. */
  id: string;
  source: HandSourceKind;
  /** Cursor in stage coordinates. */
  cursor: Vec;
  /** Cursor in window CSS pixels (HTML click-through). */
  client?: Vec;
  /** dist(thumb tip, index tip) / palm size. Mouse: 0 when the button is down, 1 otherwise. */
  pinchRatio: number;
  /** Landmarks in stage coordinates (camera/fake). */
  landmarks?: Vec3[];
  pose?: Pose;
  poseScores?: PoseScores;
  palmFacing?: boolean;
  handedness?: 'Left' | 'Right';
  confidence: number;
  /** Mouse right button: open the menu immediately. */
  secondary?: boolean;
  /** Fingertip positions to draw (index, thumb). */
  tips?: Vec[];
}

export type GestureEvent =
  | { kind: 'press'; hand: string; at: Vec; source: HandSourceKind; client?: Vec }
  | { kind: 'move'; hand: string; at: Vec; source: HandSourceKind }
  | { kind: 'release'; hand: string; at: Vec; source: HandSourceKind; lost?: boolean }
  | { kind: 'tap'; hand: string; at: Vec; source: HandSourceKind; client?: Vec }
  | { kind: 'hold'; hand: string; at: Vec; source: HandSourceKind }
  | { kind: 'hover'; hand: string; at: Vec; source: HandSourceKind; client?: Vec }
  | { kind: 'dwell'; hand: string; at: Vec }
  | { kind: 'poseHold'; hand: string; pose: Pose; at: Vec }
  | { kind: 'poseSwipe'; hand: string; pose: Pose; dir: 'left' | 'right' | 'up' | 'down'; at: Vec }
  /** Fast palm sweep (spec 02 §4.4): `path` is the newly swept segment, `r` the palm radius;
   *  `done` marks the end of a sweep (one undo entry per sweep). */
  | { kind: 'palmSwipe'; hand: string; path: Vec[]; r?: number; done?: boolean }
  /** Fast pointing fingertip (every fast frame; `stroke` numbers each flick per hand). */
  | { kind: 'flick'; hand: string; at: Vec; vel: Vec; stroke?: number }
  | { kind: 'point'; hand: string; at: Vec; moving: boolean }
  | { kind: 'twoHandStart'; a: Vec; b: Vec; hands: [string, string] }
  | { kind: 'twoHandUpdate'; a: Vec; b: Vec; hands: [string, string] }
  | { kind: 'twoHandEnd'; a: Vec; b: Vec; hands: [string, string] }
  | { kind: 'lockToggled'; locked: boolean; hand: string }
  | { kind: 'lost'; hand: string }
  | { kind: 'command'; name: string; args?: Record<string, unknown> };

export type GestureKind = GestureEvent['kind'];

/** Anything that produces hand frames each animation frame. */
export interface HandSource {
  readonly kind: HandSourceKind;
  /** Frames for this animation frame (empty when nothing is present). */
  poll(now: number): HandFrame[];
  dispose?(): void;
}
