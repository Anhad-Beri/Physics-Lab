/**
 * Camera background processing (spec 07 §2): person mask from the selfie segmenter, smoothed over time,
 * feathered, and used to build a processed camera image:
 * - `blur`: blurred room behind the sharp person
 * - `replace`: an image (theme / upload) behind the person
 * - `remove`: the person only (transparent elsewhere: the stage shows through)
 */
export type BackgroundMode = 'camera' | 'blur' | 'replace' | 'remove' | 'theme';

/** Temporal smoothing weight of the previous mask. */
export const MASK_KEEP = 0.6;
/** Feather radius (px at output scale). */
export const FEATHER_PX = 3;
/** Background blur (px). */
export const BLUR_PX = 12;

/** In-place temporal smoothing: m = keep·prev + (1 − keep)·cur. Returns `prev` (now updated). */
export function smoothMask(prev: Float32Array | null, cur: Float32Array, keep = MASK_KEEP): Float32Array {
  if (!prev || prev.length !== cur.length) return Float32Array.from(cur);
  for (let i = 0; i < cur.length; i++) prev[i] = keep * prev[i] + (1 - keep) * cur[i];
  return prev;
}

/** Confidence mask → RGBA with alpha = confidence (white). */
export function maskToRgba(mask: Float32Array, out?: Uint8ClampedArray): Uint8ClampedArray {
  const px = out && out.length === mask.length * 4 ? out : new Uint8ClampedArray(mask.length * 4);
  for (let i = 0; i < mask.length; i++) {
    const a = Math.max(0, Math.min(255, Math.round(mask[i] * 255)));
    px[i * 4] = 255;
    px[i * 4 + 1] = 255;
    px[i * 4 + 2] = 255;
    px[i * 4 + 3] = a;
  }
  return px;
}

type Img = CanvasImageSource;

/** Draw `img` cover-fit into w×h. */
function cover(g: CanvasRenderingContext2D, img: Img, iw: number, ih: number, w: number, h: number) {
  const s = Math.max(w / iw, h / ih);
  g.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
}

/** Builds processed camera frames from a video + the latest mask. */
export class BackgroundProcessor {
  /** Low-res copy of the video fed to the segmenter. */
  readonly input: HTMLCanvasElement;
  private mask: Float32Array | null = null;
  private maskCanvas: HTMLCanvasElement;
  private person: HTMLCanvasElement;
  readonly output: HTMLCanvasElement;
  private rgba: Uint8ClampedArray | undefined;
  maskW = 0;
  maskH = 0;
  /** Segmentations run so far (tests / perf). */
  runs = 0;
  lastMs = 0;

  constructor(
    readonly width = 640,
    readonly height = 360,
  ) {
    const mk = (w: number, h: number) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    };
    this.input = mk(256, 144);
    this.maskCanvas = mk(256, 144);
    this.person = mk(width, height);
    this.output = mk(width, height);
  }

  /** Resize the segmenter input to `size` px wide (performance mode: 160). */
  prepareInput(video: Img, vw: number, vh: number, size: number): HTMLCanvasElement {
    const h = Math.max(1, Math.round((size * vh) / vw));
    if (this.input.width !== size || this.input.height !== h) {
      this.input.width = size;
      this.input.height = h;
    }
    this.input.getContext('2d')!.drawImage(video, 0, 0, size, h);
    return this.input;
  }

  /** Feed a new confidence mask (w×h floats, 1 = person). */
  setMask(m: Float32Array, w: number, h: number): void {
    this.mask = smoothMask(this.mask && this.maskW === w && this.maskH === h ? this.mask : null, m);
    this.maskW = w;
    this.maskH = h;
    if (this.maskCanvas.width !== w || this.maskCanvas.height !== h) {
      this.maskCanvas.width = w;
      this.maskCanvas.height = h;
    }
    this.rgba = maskToRgba(this.mask, this.rgba);
    const data = new ImageData(this.rgba as Uint8ClampedArray<ArrayBuffer>, w, h);
    this.maskCanvas.getContext('2d')!.putImageData(data, 0, 0);
    this.runs++;
  }

  get ready(): boolean {
    return !!this.mask;
  }

  /** Compose the processed camera frame (unmirrored, video-shaped) for a mode. */
  compose(
    video: Img,
    vw: number,
    vh: number,
    mode: BackgroundMode,
    bg: Img | null,
    bgW = 0,
    bgH = 0,
  ): HTMLCanvasElement {
    const w = this.width;
    const h = this.height;
    // Person cutout: video × feathered mask.
    const p = this.person.getContext('2d')!;
    p.save();
    p.globalCompositeOperation = 'copy';
    cover(p, video, vw, vh, w, h);
    p.globalCompositeOperation = 'destination-in';
    p.filter = `blur(${FEATHER_PX}px)`;
    cover(p, this.maskCanvas, this.maskW || 1, this.maskH || 1, w, h);
    p.restore();
    const o = this.output.getContext('2d')!;
    o.save();
    o.clearRect(0, 0, w, h);
    if (mode === 'blur') {
      o.filter = `blur(${BLUR_PX}px)`;
      cover(o, video, vw, vh, w, h);
      o.filter = 'none';
    } else if (mode === 'replace') {
      if (bg && bgW && bgH) cover(o, bg, bgW, bgH, w, h);
      else {
        const gr = o.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#1d2b45');
        gr.addColorStop(1, '#0b1020');
        o.fillStyle = gr;
        o.fillRect(0, 0, w, h);
      }
    }
    o.drawImage(this.person, 0, 0);
    o.restore();
    return this.output;
  }
}
