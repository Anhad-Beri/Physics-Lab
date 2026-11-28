import type { Vec } from '../core/types';
import { STAGE_H, STAGE_W } from '../core/units';

/**
 * Affine stage → target transform: target = (stage − pan) · scale · zoom + offset.
 * Physics never sees this; only rendering and input mapping do.
 */
export class View {
  /** Target pixels per stage pixel (before zoom). */
  scale = 1;
  offsetX = 0;
  offsetY = 0;
  /** Target size in device pixels. */
  width = STAGE_W;
  height = STAGE_H;
  /** Spotlight zoom (1–3) toward focus (stage coords). */
  zoom = 1;
  focus: Vec = { x: STAGE_W / 2, y: STAGE_H / 2 };

  /** Fit the 16:9 stage inside w×h (letterbox / pillarbox), centred. */
  static fit(w: number, h: number): View {
    const v = new View();
    v.resize(w, h);
    return v;
  }

  resize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.scale = Math.min(w / STAGE_W, h / STAGE_H);
    this.offsetX = (w - STAGE_W * this.scale) / 2;
    this.offsetY = (h - STAGE_H * this.scale) / 2;
  }

  /** Cover the target (crop instead of letterbox), used by some layouts. */
  cover(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.scale = Math.max(w / STAGE_W, h / STAGE_H);
    this.offsetX = (w - STAGE_W * this.scale) / 2;
    this.offsetY = (h - STAGE_H * this.scale) / 2;
  }

  /** Map a stage rect region into a target rect (used by layouts: side, vertical crop). */
  mapRegion(
    region: { x: number; y: number; w: number; h: number },
    target: { x: number; y: number; w: number; h: number },
    mode: 'contain' | 'cover' = 'contain',
  ): void {
    const s =
      mode === 'contain'
        ? Math.min(target.w / region.w, target.h / region.h)
        : Math.max(target.w / region.w, target.h / region.h);
    this.scale = s;
    this.offsetX = target.x + (target.w - region.w * s) / 2 - region.x * s;
    this.offsetY = target.y + (target.h - region.h * s) / 2 - region.y * s;
  }

  get totalScale(): number {
    return this.scale * this.zoom;
  }

  /** Stage → target pixels. */
  toTarget(p: Vec): Vec {
    const s = this.scale;
    const z = this.zoom;
    // Zoom around the focus point in stage space.
    const zx = (p.x - this.focus.x) * z + this.focus.x;
    const zy = (p.y - this.focus.y) * z + this.focus.y;
    return { x: zx * s + this.offsetX, y: zy * s + this.offsetY };
  }

  /** Target pixels → stage. */
  toStage(p: Vec): Vec {
    const s = this.scale;
    const z = this.zoom;
    const zx = (p.x - this.offsetX) / s;
    const zy = (p.y - this.offsetY) / s;
    return { x: (zx - this.focus.x) / z + this.focus.x, y: (zy - this.focus.y) / z + this.focus.y };
  }

  /** Apply the transform to a 2D context so drawing can happen in stage coords. */
  apply(g: CanvasRenderingContext2D): void {
    const s = this.scale * this.zoom;
    const tx = this.offsetX + this.scale * (this.focus.x - this.focus.x * this.zoom);
    const ty = this.offsetY + this.scale * (this.focus.y - this.focus.y * this.zoom);
    g.setTransform(s, 0, 0, s, tx, ty);
  }

  /** The matrix [a, d, e, f] equivalent to apply() (for tests). */
  matrix(): { s: number; tx: number; ty: number } {
    return {
      s: this.scale * this.zoom,
      tx: this.offsetX + this.scale * (this.focus.x - this.focus.x * this.zoom),
      ty: this.offsetY + this.scale * (this.focus.y - this.focus.y * this.zoom),
    };
  }

  /** Visible stage rect (for culling and the zoomed spotlight). */
  visibleStage(): { x: number; y: number; w: number; h: number } {
    const a = this.toStage({ x: 0, y: 0 });
    const b = this.toStage({ x: this.width, y: this.height });
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }

  setZoom(z: number, focus?: Vec): void {
    this.zoom = Math.max(1, Math.min(3, z));
    if (focus) this.focus = { ...focus };
  }

  clone(): View {
    const v = new View();
    Object.assign(v, this, { focus: { ...this.focus } });
    return v;
  }

  /** Output presets for recording. */
  static readonly OUTPUT_SIZES = {
    '720p': { w: 1280, h: 720 },
    '1080p': { w: 1920, h: 1080 },
    vertical: { w: 1080, h: 1920 },
  } as const;
}
