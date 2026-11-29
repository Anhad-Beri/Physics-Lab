import { REDUCED_FADE_MS } from '../app/transitionSetup';
import { cropRect, NEUTRAL, type Framing } from '../render/autoframe';
import type { App } from '../app/App';
import type { Frame } from '../render/frame';
import {
  easeInOut,
  LAYOUT_TRANSITION_MS,
  planLayout,
  type LayoutName,
  type LayoutPlan,
  type Rect,
} from '../render/layouts';
import { View } from '../render/view';
import type { RecordOptions } from './recorder';

/** Layouts where auto-framing crops the camera (spec 07 §2). */
const FRAMED: LayoutName[] = ['teacher', 'side', 'vertical'];

/** Stage layers that stay visible in the teacher layout (chalk, pointers, HUD). */
export const TEACHER_LAYERS = ['strokes', 'strokePreview', 'laser', 'cursors', 'hud', 'crossfade'];

type Video = CanvasImageSource & { videoWidth?: number; videoHeight?: number };

/** Draw the camera cover-cropped into `r` (mirrored), as a rect or a round bubble. */
function drawCamera(
  g: CanvasRenderingContext2D,
  f: Frame,
  r: Rect,
  shape: 'rect' | 'bubble',
  panel: string,
  framing?: Framing,
): void {
  g.save();
  g.beginPath();
  if (shape === 'bubble') g.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2);
  else g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  const video = f.video as Video | null;
  if (video && f.videoSize) {
    const { w, h } = f.videoSize;
    // Cover crop (auto-framing moves / zooms it toward the teacher's face).
    const src = cropRect(w, h, r.w / r.h, framing ?? NEUTRAL);
    if (f.cameraFilter) g.filter = f.cameraFilter;
    if (f.mirror) {
      g.translate(r.x + r.w, 0);
      g.scale(-1, 1);
      g.drawImage(video, src.x, src.y, src.w, src.h, 0, r.y, r.w, r.h);
    } else g.drawImage(video, src.x, src.y, src.w, src.h, r.x, r.y, r.w, r.h);
  } else {
    // No camera: a quiet placeholder so the layout still reads.
    g.fillStyle = panel;
    g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.font = `${Math.round(Math.min(r.w, r.h) * 0.4)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('👤', r.x + r.w / 2, r.y + r.h / 2);
  }
  g.restore();
  if (shape === 'bubble') {
    g.save();
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.lineWidth = Math.max(2, r.w * 0.02);
    g.beginPath();
    g.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}

/** Fit an image into `r` (contain) on a panel background. */
function drawSlide(
  g: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  r: Rect,
  panel: string,
) {
  g.fillStyle = panel;
  g.fillRect(r.x, r.y, r.w, r.h);
  const pad = Math.round(r.w * 0.03);
  const s = Math.min((r.w - 2 * pad) / img.width, (r.h - 2 * pad) / img.height);
  const w = img.width * s;
  const h = img.height * s;
  g.drawImage(img, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h);
}

/** The plan the app would use for a w×h target right now. */
export function currentPlan(app: App, name: LayoutName, w: number, h: number): LayoutPlan {
  return planLayout(name, w, h, {
    hasCamera: !!(app.lastFrame ?? app.buildFrame()).video,
    corner: app.bubbleCorner,
    action: app.actionRegion ?? undefined,
    sideSlide: !!app.boards?.sideSlide(),
  });
}

/**
 * Draw one layout into g (w×h). Returns the View that maps the stage into its rect (input mapping
 * for the window preview). The window preview and the recorded output both come from here.
 */
export function drawLayout(
  app: App,
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  plan: LayoutPlan,
  output = false,
): View {
  const f = app.lastFrame ?? app.buildFrame();
  const theme = f.rc.theme;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  const cam = plan.camera;
  if (cam?.under) {
    if (f.ext.cameraCutout) {
      // Background removed: the person stands in front of the theme.
      const gr = g.createLinearGradient(0, cam.rect.y, 0, cam.rect.y + cam.rect.h);
      gr.addColorStop(0, theme.bg);
      gr.addColorStop(1, theme.bg2);
      g.fillStyle = gr;
      g.fillRect(cam.rect.x, cam.rect.y, cam.rect.w, cam.rect.h);
    }
    drawCamera(
      g,
      f,
      cam.rect,
      cam.shape,
      theme.panel,
      FRAMED.includes(plan.name) ? f.cameraFraming : undefined,
    );
    if (plan.name === 'full' || plan.name === 'teacher') {
      g.fillStyle = 'rgba(4,7,14,.16)';
      g.fillRect(cam.rect.x, cam.rect.y, cam.rect.w, cam.rect.h);
    }
  }
  const view = new View();
  view.width = w;
  view.height = h;
  const st = plan.stage;
  if (st) {
    view.mapRegion(st.region, st.rect, st.mode);
    view.setZoom(app.view.zoom, app.view.focus);
    const skip = app.blankSkip(plan.slide ? ['board'] : []);
    if (plan.chalkOnly) skip.push(...app.renderer.layerNames.filter((n) => !TEACHER_LAYERS.includes(n)));
    g.save();
    g.beginPath();
    g.rect(st.rect.x, st.rect.y, st.rect.w, st.rect.h);
    g.clip();
    // Letterbox bars blend with the theme (side layout) instead of black.
    if (st.themeBg) {
      g.fillStyle = theme.bg;
      g.fillRect(st.rect.x, st.rect.y, st.rect.w, st.rect.h);
    }
    app.renderer.render(
      g,
      view,
      { ...f, video: null, drawBackground: st.themeBg && f.drawBackground, ext: { ...f.ext, output } },
      { clear: false, skip },
    );
    g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (plan.slide) {
    const img = app.boards?.sideSlide();
    if (img) drawSlide(g, img, plan.slide, theme.panel);
  }
  if (cam && !cam.under) drawCamera(g, f, cam.rect, cam.shape, theme.panel);
  return view;
}

/**
 * Draws a target's layout with the 400 ms crossfade when the layout changes (recorded: the output
 * compositor and the window preview each own one).
 */
export class LayoutComposer {
  private last: LayoutName | null = null;
  private prev: LayoutName | null = null;
  private since = -Infinity;
  private buffer: HTMLCanvasElement | null = null;

  /** `output`: this target is the recorded output (draws recorded cursors; the window has an overlay). */
  constructor(
    private app: App,
    private output = false,
  ) {}

  compose(g: CanvasRenderingContext2D, w: number, h: number, name: LayoutName): View {
    const app = this.app;
    if (name !== this.last) {
      this.prev = this.last;
      this.last = name;
      this.since = app.now;
    }
    const k = (app.now - this.since) / (app.reducedMotion ? REDUCED_FADE_MS : LAYOUT_TRANSITION_MS);
    const view = drawLayout(app, g, w, h, currentPlan(app, name, w, h), this.output);
    if (this.prev && k < 1 && typeof document !== 'undefined') {
      const b = (this.buffer ??= document.createElement('canvas'));
      if (b.width !== w || b.height !== h) {
        b.width = w;
        b.height = h;
      }
      const bg = b.getContext('2d');
      if (bg) {
        drawLayout(app, bg, w, h, currentPlan(app, this.prev, w, h), this.output);
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 1 - easeInOut(Math.max(0, k));
        g.drawImage(b, 0, 0);
        g.restore();
      }
    } else this.prev = null;
    return view;
  }

  get transitioning(): boolean {
    return this.prev !== null;
  }
}

/**
 * Output compositor (spec 07 §1). Draws the recorded frame at the output size from the app's current
 * layout (or a forced one, e.g. the vertical preset). HTML UI is never drawn.
 */
export class Compositor {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private composer: LayoutComposer;
  /** Forced layout (vertical preset); null = follow the app's layout. */
  layout: RecordOptions['layout'] | null = null;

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
    this.composer = new LayoutComposer(app, true);
  }

  draw(): void {
    const name = (this.layout as LayoutName | null) ?? this.app.effectiveLayout();
    this.composer.compose(this.ctx, this.width, this.height, name);
  }
}
