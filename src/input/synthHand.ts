import type { Vec, Vec3 } from '../core/types';
import { handCursor, handFeatures } from './handPose';
import type { Pose } from './types';

/** A scripted hand for tests and the onboarding demo (spec 02 §7). */
export interface FakeHandSpec {
  pose: Pose;
  /** Where the cursor should be (stage px). */
  at: Vec;
  scale?: number;
  /** Degrees, clockwise on screen. */
  rotation?: number;
  handedness?: 'Left' | 'Right';
  facing?: 'camera' | 'away';
  /** Fraction of palm size (0.03 = 3%). */
  noise?: number;
  /** Seed for deterministic noise. */
  seed?: number;
}

const P = 120; // palm size (wrist → middle MCP) at scale 1

type Curl = [number, number, number]; // MCP, PIP, DIP bend in degrees
const STRAIGHT: Curl = [0, 0, 0];
const CURLED: Curl = [80, 80, 40];
const HALF: Curl = [28, 32, 20];

interface FingerGeo {
  mcp: Vec;
  len: [number, number, number];
  splay: number;
}

const GEO: Record<'index' | 'middle' | 'ring' | 'pinky', FingerGeo> = {
  index: { mcp: { x: -0.32, y: -0.92 }, len: [0.45, 0.27, 0.22], splay: -6 },
  middle: { mcp: { x: 0, y: -1 }, len: [0.5, 0.3, 0.24], splay: 0 },
  ring: { mcp: { x: 0.28, y: -0.93 }, len: [0.46, 0.28, 0.22], splay: 5 },
  pinky: { mcp: { x: 0.52, y: -0.8 }, len: [0.36, 0.2, 0.18], splay: 12 },
};

type ThumbKind = 'out' | 'tucked' | 'pinch';
const THUMB_OUT: Vec3[] = [
  { x: -0.25, y: -0.22, z: 0 },
  { x: -0.5, y: -0.4, z: 0 },
  { x: -0.85, y: -0.44, z: 0 },
  { x: -1.2, y: -0.45, z: 0 },
];
const THUMB_TUCKED: Vec3[] = [
  { x: -0.25, y: -0.2, z: 0 },
  { x: -0.4, y: -0.4, z: -0.05 },
  { x: -0.2, y: -0.7, z: -0.12 },
  { x: 0.05, y: -0.85, z: -0.15 },
];

interface PoseShape {
  fingers: Record<'index' | 'middle' | 'ring' | 'pinky', Curl>;
  thumb: ThumbKind;
  /** Extra canonical rotation (deg) so e.g. the thumb points up for thumbsUp. */
  base?: number;
  /** Index/middle splay for the V sign. */
  v?: boolean;
}

const SHAPES: Record<Pose, PoseShape> = {
  none: { fingers: { index: HALF, middle: HALF, ring: HALF, pinky: HALF }, thumb: 'tucked' },
  pinch: { fingers: { index: HALF, middle: STRAIGHT, ring: STRAIGHT, pinky: STRAIGHT }, thumb: 'pinch' },
  point: { fingers: { index: STRAIGHT, middle: CURLED, ring: CURLED, pinky: CURLED }, thumb: 'tucked' },
  palm: { fingers: { index: STRAIGHT, middle: STRAIGHT, ring: STRAIGHT, pinky: STRAIGHT }, thumb: 'out' },
  fist: { fingers: { index: CURLED, middle: CURLED, ring: CURLED, pinky: CURLED }, thumb: 'tucked' },
  thumbsUp: {
    fingers: { index: CURLED, middle: CURLED, ring: CURLED, pinky: CURLED },
    thumb: 'out',
    base: 90,
  },
  peace: {
    fingers: { index: STRAIGHT, middle: STRAIGHT, ring: CURLED, pinky: CURLED },
    thumb: 'tucked',
    v: true,
  },
  callMe: { fingers: { index: CURLED, middle: CURLED, ring: CURLED, pinky: STRAIGHT }, thumb: 'out' },
};

function finger(g: FingerGeo, curl: Curl, splayExtra: number): Vec3[] {
  const pts: Vec3[] = [{ x: g.mcp.x, y: g.mcp.y, z: 0 }];
  const splay = ((g.splay + splayExtra) * Math.PI) / 180;
  let bend = 0;
  let cur = { ...pts[0] };
  for (let i = 0; i < 3; i++) {
    bend += (curl[i] * Math.PI) / 180;
    const l = g.len[i];
    // Bending folds the finger toward the camera (−z) and back down the image (+y).
    const along = Math.cos(bend);
    const dir = { x: Math.sin(splay) * along, y: -Math.cos(splay) * along, z: -Math.sin(bend) };
    cur = { x: cur.x + dir.x * l, y: cur.y + dir.y * l, z: cur.z + dir.z * l };
    pts.push(cur);
  }
  return pts;
}

/** Tiny deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 21 landmarks (stage px) for a pose; the hand is placed so its cursor lands on `at`. */
export function synthHand(spec: FakeHandSpec): Vec3[] {
  const shape = SHAPES[spec.pose] ?? SHAPES.none;
  const s = (spec.scale ?? 1) * P;
  const lm: Vec3[] = new Array(21);
  lm[0] = { x: 0, y: 0, z: 0 };
  const thumb = shape.thumb === 'out' ? THUMB_OUT : THUMB_TUCKED;
  for (let i = 0; i < 4; i++) lm[1 + i] = { ...thumb[i] };
  const names = ['index', 'middle', 'ring', 'pinky'] as const;
  names.forEach((n, fi) => {
    const extra = shape.v ? (n === 'index' ? -10 : n === 'middle' ? 10 : 0) : 0;
    const pts = finger(GEO[n], shape.fingers[n], extra);
    for (let j = 0; j < 4; j++) lm[5 + fi * 4 + j] = pts[j];
  });
  if (shape.thumb === 'pinch') {
    // Thumb tip meets the index tip.
    const tip = lm[8];
    lm[4] = { x: tip.x - 0.05, y: tip.y + 0.04, z: tip.z };
    lm[3] = { x: (lm[2].x + lm[4].x) / 2 - 0.12, y: (lm[2].y + lm[4].y) / 2, z: 0 };
  }
  // Base + user rotation (deg, clockwise on screen), then scale.
  const rot = (((shape.base ?? 0) + (spec.rotation ?? 0)) * Math.PI) / 180;
  const c = Math.cos(rot);
  const si = Math.sin(rot);
  let pts = lm.map((p) => ({ x: (p.x * c - p.y * si) * s, y: (p.x * si + p.y * c) * s, z: p.z * s }));
  // Left hand / back of the hand: mirror around the wrist.
  const mirror = (spec.handedness === 'Left') !== (spec.facing === 'away');
  if (mirror) pts = pts.map((p) => ({ x: -p.x, y: p.y, z: p.z }));
  if (spec.facing === 'away') pts = pts.map((p) => ({ ...p, z: -p.z }));
  if (spec.noise) {
    const r = rng(spec.seed ?? 1);
    const n = spec.noise * s;
    pts = pts.map((p) => ({ x: p.x + (r() * 2 - 1) * n, y: p.y + (r() * 2 - 1) * n, z: p.z }));
  }
  // Place so the cursor sits at `at`.
  const f = handFeatures(pts);
  const cur = handCursor(pts, f.pinchRatio);
  return pts.map((p) => ({ x: p.x + spec.at.x - cur.x, y: p.y + spec.at.y - cur.y, z: p.z }));
}
