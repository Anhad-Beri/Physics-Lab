import type { App } from '../app/App';
import { View } from '../render/view';
import type { RecordOptions } from './recorder';

/**
 * Output compositor (spec 07 §1). Draws the recorded frame at the output size: the stage layers
 * (camera background, things, chalk, HUD…) through a View fitted to the output. HTML UI is never drawn.
 * T088 adds the board/side/teacher/vertical layouts and transitions; until then every layout uses
 * `full` (the vertical preset letterboxes the stage into the 9:16 frame).
 */
export class Compositor {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private view: View;
  layout: RecordOptions['layout'] = 'full';

  constructor(
    private app: App,
    readonly width: number,
    readonly height: number,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.view = View.fit(width, height);
  }

  draw(): void {
    const g = this.ctx;
    g.fillStyle = '#000';
    g.fillRect(0, 0, this.width, this.height);
    // Keep the window's spotlight zoom in the recording (spec 07 §2).
    this.view.setZoom(this.app.view.zoom, this.app.view.focus);
    this.app.renderTo(g, this.view, { clear: false });
  }
}
