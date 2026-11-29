import type { Vec } from '../core/types';
import { chaikin, pathLength, processStroke, type RDP_EPSILON } from './smoothing';

/** Minimum distance between captured points (px, spec 03 §1). */
export const MIN_SPACING = 3;
/** Strokes shorter than this are taps (select a thing even in draw mode). */
export const TAP_LENGTH = 12;

export interface FinishedStroke {
  hand: string;
  raw: Vec[];
  points: Vec[];
  length: number;
  startedAt: number;
  endedAt: number;
}

export type StrokeEnd = { kind: 'tap'; at: Vec; hand: string } | ({ kind: 'stroke' } & FinishedStroke);

interface Live {
  pts: Vec[];
  t0: number;
}

/**
 * Per-hand stroke capture: press starts, move appends (> 3 px apart), release ends and processes.
 * Mouse and hands behave identically.
 */
export class StrokeCapture {
  private live = new Map<string, Live>();
  constructor(readonly kind: keyof typeof RDP_EPSILON = 'physical') {}

  begin(hand: string, at: Vec, now = 0): void {
    this.live.set(hand, { pts: [{ ...at }], t0: now });
  }

  add(hand: string, at: Vec): boolean {
    const l = this.live.get(hand);
    if (!l) return false;
    const last = l.pts[l.pts.length - 1];
    if (Math.hypot(at.x - last.x, at.y - last.y) <= MIN_SPACING) return false;
    l.pts.push({ ...at });
    return true;
  }

  end(hand: string, at?: Vec, now = 0): StrokeEnd | null {
    const l = this.live.get(hand);
    if (!l) return null;
    this.live.delete(hand);
    if (at) {
      const last = l.pts[l.pts.length - 1];
      if (Math.hypot(at.x - last.x, at.y - last.y) > 0.5) l.pts.push({ ...at });
    }
    const length = pathLength(l.pts);
    if (length < TAP_LENGTH) return { kind: 'tap', at: l.pts[0], hand };
    return {
      kind: 'stroke',
      hand,
      raw: l.pts,
      points: processStroke(l.pts, this.kind),
      length,
      startedAt: l.t0,
      endedAt: now,
    };
  }

  cancel(hand: string): void {
    this.live.delete(hand);
  }

  has(hand: string): boolean {
    return this.live.has(hand);
  }

  get active(): boolean {
    return this.live.size > 0;
  }

  /** Live preview polylines (lightly smoothed). */
  previews(): { hand: string; points: Vec[] }[] {
    return [...this.live].map(([hand, l]) => ({
      hand,
      points: l.pts.length > 2 ? chaikin(l.pts, 1) : l.pts,
    }));
  }
}
