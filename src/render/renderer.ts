import type { Frame } from './frame';
import type { View } from './view';

export type LayerFn = (g: CanvasRenderingContext2D, f: Frame) => void;

export interface Layer {
  name: string;
  /** Back-to-front order (ARCHITECTURE §5): background 10, board 20, grid 30, fields 40, things 50, motion 60,
   *  vectors 70, strokes 80, measure 90, widgets 100, hud 110, menu 120, cursors 130. */
  order: number;
  draw: LayerFn;
  /** Skip when false (e.g. cursors hidden in the recording). */
  enabled?: (f: Frame) => boolean;
}

/** Draws the recorded stage layers in stage coordinates through a View. Each layer is isolated. */
export class Renderer {
  private layers: Layer[] = [];
  private failed = new Map<string, number>();
  errors = 0;

  add(layer: Layer): void {
    this.layers = this.layers.filter((l) => l.name !== layer.name);
    this.layers.push(layer);
    this.layers.sort((a, b) => a.order - b.order);
  }

  remove(name: string): void {
    this.layers = this.layers.filter((l) => l.name !== name);
  }

  get layerNames(): string[] {
    return this.layers.map((l) => l.name);
  }

  render(
    g: CanvasRenderingContext2D,
    view: View,
    f: Frame,
    opts: { clear?: boolean; skip?: string[] } = {},
  ): void {
    if (opts.clear !== false) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, view.width, view.height);
    }
    for (const l of this.layers) {
      if (opts.skip?.includes(l.name)) continue;
      if (l.enabled && !l.enabled(f)) continue;
      g.save();
      view.apply(g);
      try {
        l.draw(g, f);
      } catch (e) {
        this.errors++;
        const n = (this.failed.get(l.name) ?? 0) + 1;
        this.failed.set(l.name, n);
        if (n === 1) console.warn(`[render] layer ${l.name} failed`, e);
      }
      g.restore();
    }
  }
}
