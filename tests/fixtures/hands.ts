import type { Vec } from '../../src/core/types';
import type { Pose } from '../../src/input/types';
import { synthHand, type FakeHandSpec } from '../../src/input/synthHand';

export { synthHand };
export type { FakeHandSpec };

const FPS = 30;
const frames = (ms: number, fps = FPS) => Math.max(1, Math.round((ms * fps) / 1000));
const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

type Opts = Partial<Omit<FakeHandSpec, 'pose' | 'at'>>;

/** Open hand → pinch at `from` → drag to `to` over ms → open again. */
export function pinchDrag(from: Vec, to: Vec, ms: number, o: Opts = {}): FakeHandSpec[][] {
  const out: FakeHandSpec[][] = [];
  out.push([{ ...o, pose: 'palm', at: from }], [{ ...o, pose: 'palm', at: from }]);
  const n = frames(ms);
  for (let i = 0; i <= n; i++) out.push([{ ...o, pose: 'pinch', at: lerp(from, to, i / n) }]);
  out.push([{ ...o, pose: 'palm', at: to }], [{ ...o, pose: 'palm', at: to }]);
  return out;
}

/** Hold a pose still for ms (with a short neutral lead-in and lead-out). */
export function holdPose(pose: Pose, at: Vec, ms: number, o: Opts = {}): FakeHandSpec[][] {
  const out: FakeHandSpec[][] = [[{ ...o, pose: 'none', at }]];
  const n = frames(ms);
  for (let i = 0; i < n; i++) out.push([{ ...o, pose, at, seed: i + 1 }]);
  out.push([{ ...o, pose: 'none', at }]);
  return out;
}

/** Move a pose from → to over ms. */
export function swipe(pose: Pose, from: Vec, to: Vec, ms: number, o: Opts = {}): FakeHandSpec[][] {
  const n = frames(ms);
  const out: FakeHandSpec[][] = [];
  for (let i = 0; i <= n; i++) out.push([{ ...o, pose, at: lerp(from, to, i / n) }]);
  return out;
}

/** Two pinching hands around `center`, distance d0→d1 and angle a0→a1 (deg) over ms. */
export function twoHandStretch(
  center: Vec,
  d0: number,
  d1: number,
  a0: number,
  a1: number,
  ms: number,
): FakeHandSpec[][] {
  const pos = (d: number, a: number, sgn: number): Vec => {
    const r = (a * Math.PI) / 180;
    return { x: center.x + (sgn * d * Math.cos(r)) / 2, y: center.y + (sgn * d * Math.sin(r)) / 2 };
  };
  const out: FakeHandSpec[][] = [];
  const open = (d: number, a: number): FakeHandSpec[] => [
    { pose: 'palm', at: pos(d, a, -1), handedness: 'Left' },
    { pose: 'palm', at: pos(d, a, 1), handedness: 'Right' },
  ];
  out.push(open(d0, a0), open(d0, a0));
  const n = frames(ms);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const d = d0 + (d1 - d0) * t;
    const a = a0 + (a1 - a0) * t;
    out.push([
      { pose: 'pinch', at: pos(d, a, -1), handedness: 'Left' },
      { pose: 'pinch', at: pos(d, a, 1), handedness: 'Right' },
    ]);
  }
  out.push(open(d1, a1), open(d1, a1));
  return out;
}

/** Concatenate sequences. */
export const seq = (...parts: FakeHandSpec[][][]): FakeHandSpec[][] => parts.flat();
/** No hands for ms. */
export const gap = (ms: number): FakeHandSpec[][] => Array.from({ length: frames(ms) }, () => []);
