import type { Vec } from '../../core/types';
import { StrokeCapture, type FinishedStroke } from '../../drawing/strokes';
import type { RDP_EPSILON } from '../../drawing/smoothing';
import type { GestureEvent } from '../types';
import type { Tool } from '../interaction';

export interface StrokeToolOpts {
  name: string;
  kind: keyof typeof RDP_EPSILON;
  /** Preview colour (CSS). */
  colour: () => string;
  /** Physical tools preview dashed, chalk solid (spec 03 §1). */
  dashed: boolean;
  width?: () => number;
  now: () => number;
  /** A finished stroke (processed points). */
  onStroke(s: FinishedStroke): void;
  /** Short stroke = tap: select a thing even in draw mode. */
  onTap?(at: Vec, hand: string): void;
}

/** Any stroke-based tool (draw, chalk, eraser…): capture + live preview + processing on release. */
export class StrokeTool implements Tool {
  readonly name: string;
  readonly capture: StrokeCapture;

  constructor(readonly o: StrokeToolOpts) {
    this.name = o.name;
    this.capture = new StrokeCapture(o.kind);
  }

  press(e: Extract<GestureEvent, { kind: 'press' }>): boolean {
    this.capture.begin(e.hand, e.at, this.o.now());
    return true;
  }

  move(e: Extract<GestureEvent, { kind: 'move' }>): void {
    this.capture.add(e.hand, e.at);
  }

  release(e: Extract<GestureEvent, { kind: 'release' }>): void {
    const r = this.capture.end(e.hand, e.at, this.o.now());
    if (!r) return;
    if (r.kind === 'tap') this.o.onTap?.(r.at, r.hand);
    else this.o.onStroke(r);
  }

  cancel(hand: string): void {
    this.capture.cancel(hand);
  }

  deactivate(): void {
    for (const p of this.capture.previews()) this.capture.cancel(p.hand);
  }

  /** Draw live previews (stage coords; called from the recorded cursors/preview layer). */
  drawPreview(g: CanvasRenderingContext2D, pxScale = 1): void {
    for (const p of this.capture.previews())
      drawPolyline(
        g,
        p.points,
        this.o.colour(),
        this.o.width?.() ?? 4,
        this.o.dashed ? [12 * pxScale, 8 * pxScale] : [],
      );
  }
}

export function drawPolyline(
  g: CanvasRenderingContext2D,
  pts: readonly Vec[],
  colour: string,
  width: number,
  dash: number[] = [],
): void {
  if (pts.length < 2) return;
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.setLineDash(dash);
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.stroke();
  g.restore();
}
