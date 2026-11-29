import type { RenderCtx, ThingId, Vec } from '../core/types';
import type { Lab } from '../sim/lab';

export interface Caption {
  title: string;
  text: string;
}

/**
 * Everything the recorded layers need to draw one frame. Features add optional fields here and a layer
 * that reads them, so the renderer itself never changes.
 */
export interface Frame {
  lab: Lab;
  rc: RenderCtx;
  gName: string;
  air: boolean;
  vectors: boolean;
  showMomentum: boolean;
  caption: Caption | null;
  /** Top-right state badges (⏸ PAUSED, 🐢 0.25×…). */
  badges: string[];
  /** Short-lived centre messages (e.g. "+1/60 s"). */
  flash?: { text: string; until: number } | null;
  /** Camera frame for the background layer (mirrored, cover-fit). */
  video?: CanvasImageSource | null;
  videoSize?: { w: number; h: number };
  mirror?: boolean;
  /** Auto-framing crop for the camera (teacher / side / vertical). */
  cameraFraming?: import('./autoframe').Framing;
  /** Canvas filter for the camera (lighting boost), '' = none. */
  cameraFilter?: string;
  /** Whether the stage draws the theme background (false when the compositor draws the camera). */
  drawBackground: boolean;
  /** Grid + axes. */
  grid: boolean;
  origin?: Vec;
  /** Readout box next to the selection. */
  showReadout: boolean;
  /** Ids drawn with a selection outline. */
  selected: ThingId | null;
  /** Layer-specific extras (menu state, cursors, strokes…), keyed by feature. */
  ext: Record<string, unknown>;
}
