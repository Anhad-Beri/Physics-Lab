import type { Vec } from '../core/types';
import type { Recognized } from './recognizer';

/** Default ball: r = 30 px, 1 kg. Default box: 64 px, 2 kg. */
const BALL_R = 30;
const BOX_SIDE = 64;

const NICE = [0.1, 0.2, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50];
/** Round to a "nice" teaching value. */
export function niceMass(m: number): number {
  let best = NICE[0];
  for (const n of NICE) if (Math.abs(Math.log(n / m)) < Math.abs(Math.log(best / m))) best = n;
  return best;
}

/** What a recognized shape becomes: an equipment add, or null for freeform. */
export interface Conversion {
  type: string;
  at: Vec;
  params: Record<string, unknown>;
  label: string;
}

const deg = (r: number) => (r * 180) / Math.PI;

/** Interior angle at v (radians) between rays to p and q. */
function angleAt(v: Vec, p: Vec, q: Vec): number {
  const a = Math.atan2(p.y - v.y, p.x - v.x);
  const b = Math.atan2(q.y - v.y, q.x - v.x);
  let d = Math.abs(a - b);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d;
}

/** Spec 03 §7 conversions. `hasDef` checks optional equipment (container arrives in T049). */
export function conversionFor(r: Recognized, hasDef: (type: string) => boolean): Conversion | null {
  switch (r.kind) {
    case 'line': {
      const at = { x: (r.a.x + r.b.x) / 2, y: (r.a.y + r.b.y) / 2 };
      let a = r.angleDeg;
      if (a > 90) a -= 180;
      if (a < -90) a += 180;
      const steep = Math.abs(a) > 60;
      return {
        type: steep ? 'wall' : 'platform',
        at,
        params: { len: r.length, angle: Math.round(a) },
        label: steep ? 'wall' : 'platform',
      };
    }
    case 'circle': {
      const size = r.r / BALL_R;
      return {
        type: 'ball',
        at: r.c,
        params: { size, mass: niceMass(size * size), hover: true },
        label: 'ball',
      };
    }
    case 'rect': {
      const size = Math.sqrt(r.w * r.h) / BOX_SIDE;
      return {
        type: 'box',
        at: r.c,
        params: {
          size,
          aspect: r.w / r.h,
          angle: r.angle,
          mass: niceMass((2 * r.w * r.h) / BOX_SIDE ** 2),
          hover: true,
        },
        label: 'box',
      };
    }
    case 'triangle': {
      // No level base: a dynamic triangle object.
      if (!r.base)
        return {
          type: 'blob',
          at: r.corners[0],
          params: { outline: r.corners, hover: true },
          label: 'triangle',
        };
      const { a, b } = r.base;
      const apex = r.corners.find((c) => c !== a && c !== b)!;
      const thA = angleAt(a, b, apex);
      const thB = angleAt(b, a, apex);
      // The ramp surface runs from the base vertex with the smaller angle up to the apex.
      const v = thA <= thB ? a : b;
      const theta = Math.round(deg(Math.min(thA, thB)));
      if (theta < 5 || theta > 70)
        return {
          type: 'blob',
          at: r.corners[0],
          params: { outline: r.corners, hover: true },
          label: 'triangle',
        };
      const len = Math.hypot(apex.x - v.x, apex.y - v.y);
      return {
        type: 'ramp',
        at: { x: (v.x + apex.x) / 2, y: (v.y + apex.y) / 2 },
        // Positive angle = right side lower; a surface rising to the right (v on the left) is flipped.
        params: { angle: theta, len, flip: v === a },
        label: `ramp (${theta}°)`,
      };
    }
    case 'u':
      return hasDef('container')
        ? { type: 'container', at: r.points[0], params: { points: r.points }, label: 'container' }
        : null;
    default:
      return null;
  }
}
