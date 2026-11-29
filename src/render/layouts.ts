import { STAGE_H, STAGE_W } from '../core/units';
import type { Vec } from '../core/types';

/** Output layouts (spec 07 §1). */
export const LAYOUTS = ['full', 'board', 'side', 'teacher', 'vertical'] as const;
export type LayoutName = (typeof LAYOUTS)[number];
export type Corner = 'br' | 'bl' | 'tr' | 'tl';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutPlan {
  name: LayoutName;
  /** The part of the target the layout uses (vertical is pillarboxed in a landscape target). */
  frame: Rect;
  /** Where the teacher's camera goes. `under` = drawn before the stage (full / teacher / panels). */
  camera: { rect: Rect; shape: 'rect' | 'bubble'; under: boolean } | null;
  /** Which stage region goes where. */
  stage: { region: Rect; rect: Rect; mode: 'contain' | 'cover'; themeBg: boolean } | null;
  /** Teacher layout: only chalk, cursors and the HUD from the stage. */
  chalkOnly: boolean;
  /** Side layout with a side slide: the slide panel. */
  slide: Rect | null;
}

export interface LayoutOpts {
  hasCamera: boolean;
  /** Bubble position (board layout and the side-slide bubble). */
  corner?: Corner;
  /** Vertical: the stage region to show (action region). */
  action?: Rect;
  /** Side: the scene has a side slide. */
  sideSlide?: boolean;
}

export const FULL_STAGE: Rect = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
/** Bubble height as a fraction of the frame height. */
export const BUBBLE_FRAC = 0.22;
/** Side layout: teacher / slide panel width fraction. */
export const SIDE_FRAC = 0.4;
/** Vertical layout: teacher band height fraction. */
export const VERTICAL_TOP = 0.4;
/** The vertical stage band's aspect (w/h) for a 9:16 frame. */
export const VERTICAL_STAGE_ASPECT = 9 / (16 * (1 - VERTICAL_TOP));
/** Minimum width of the vertical action region (6 m). */
export const ACTION_MIN_W = 600;

export function bubbleRect(frame: Rect, corner: Corner = 'br'): Rect {
  const d = Math.round(frame.h * BUBBLE_FRAC);
  const m = Math.round(frame.h * 0.03);
  const x = corner.endsWith('r') ? frame.x + frame.w - d - m : frame.x + m;
  const y = corner.startsWith('b') ? frame.y + frame.h - d - m : frame.y + m;
  return { x, y, w: d, h: d };
}

/** The largest w:h rect centred in `t`. */
export function fitAspect(t: { w: number; h: number }, aspect: number): Rect {
  const w = Math.min(t.w, t.h * aspect);
  const h = w / aspect;
  return { x: (t.w - w) / 2, y: (t.h - h) / 2, w, h };
}

/** Where each part of a layout goes for a target of w×h pixels. */
export function planLayout(name: LayoutName, w: number, h: number, o: LayoutOpts): LayoutPlan {
  const all: Rect = { x: 0, y: 0, w, h };
  const plan = (p: Partial<LayoutPlan>): LayoutPlan => ({
    name,
    frame: all,
    camera: null,
    stage: null,
    chalkOnly: false,
    slide: null,
    ...p,
  });
  switch (name) {
    case 'full':
      return plan({
        camera: o.hasCamera ? { rect: all, shape: 'rect', under: true } : null,
        stage: { region: FULL_STAGE, rect: all, mode: 'contain', themeBg: !o.hasCamera },
      });
    case 'board':
      return plan({
        stage: { region: FULL_STAGE, rect: all, mode: 'contain', themeBg: true },
        camera: { rect: bubbleRect(all, o.corner), shape: 'bubble', under: false },
      });
    case 'side': {
      const left: Rect = { x: 0, y: 0, w: Math.round(w * SIDE_FRAC), h };
      const right: Rect = { x: left.w, y: 0, w: w - left.w, h };
      return plan({
        stage: { region: FULL_STAGE, rect: right, mode: 'contain', themeBg: true },
        slide: o.sideSlide ? left : null,
        camera: o.sideSlide
          ? {
              rect: bubbleRect(left, o.corner === 'tl' || o.corner === 'tr' ? 'tl' : 'bl'),
              shape: 'bubble',
              under: false,
            }
          : { rect: left, shape: 'rect', under: true },
      });
    }
    case 'teacher':
      return plan({
        camera: o.hasCamera ? { rect: all, shape: 'rect', under: true } : null,
        stage: { region: FULL_STAGE, rect: all, mode: 'contain', themeBg: !o.hasCamera },
        chalkOnly: true,
      });
    case 'vertical': {
      const frame = fitAspect({ w, h }, 9 / 16);
      const top = Math.round(frame.h * VERTICAL_TOP);
      return plan({
        frame,
        camera: { rect: { x: frame.x, y: frame.y, w: frame.w, h: top }, shape: 'rect', under: true },
        stage: {
          region: o.action ?? defaultAction(),
          rect: { x: frame.x, y: frame.y + top, w: frame.w, h: frame.h - top },
          mode: 'cover',
          themeBg: true,
        },
      });
    }
  }
}

function defaultAction(): Rect {
  const h = STAGE_H;
  const w = h * VERTICAL_STAGE_ASPECT;
  return { x: (STAGE_W - w) / 2, y: 0, w, h };
}

/**
 * Vertical action region (spec 07 §1): the bounding box of moving things + the selection, padded,
 * at least 6 m wide, with the stage band's aspect, kept inside the stage. Null when nothing qualifies.
 */
export function actionTarget(points: { at: Vec; r: number }[], aspect = VERTICAL_STAGE_ASPECT): Rect | null {
  if (!points.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.at.x - p.r);
    y0 = Math.min(y0, p.at.y - p.r);
    x1 = Math.max(x1, p.at.x + p.r);
    y1 = Math.max(y1, p.at.y + p.r);
  }
  const pad = 80;
  let w = Math.max(ACTION_MIN_W, x1 - x0 + 2 * pad, ((y1 - y0 + 2 * pad) * aspect) | 0);
  let h = w / aspect;
  if (h > STAGE_H) {
    h = STAGE_H;
    w = h * aspect;
  }
  w = Math.min(w, STAGE_W);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return {
    x: Math.min(STAGE_W - w, Math.max(0, cx - w / 2)),
    y: Math.min(STAGE_H - h, Math.max(0, cy - h / 2)),
    w,
    h,
  };
}

/** Move `cur` toward `target` (exponential smoothing, k per frame). */
export function smoothRect(cur: Rect, target: Rect, k = 0.08): Rect {
  return {
    x: cur.x + (target.x - cur.x) * k,
    y: cur.y + (target.y - cur.y) * k,
    w: cur.w + (target.w - cur.w) * k,
    h: cur.h + (target.h - cur.h) * k,
  };
}

/** Ease-in-out for the 400 ms layout transition. */
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
export const LAYOUT_TRANSITION_MS = 400;
