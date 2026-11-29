/**
 * Auto-framing (spec 07 §2): the teacher's face box → a smoothed crop of the camera so they stay
 * centred in the teacher / side / vertical layouts. Normalised video coordinates (0–1).
 */
export interface Framing {
  /** Crop centre (0–1 of the video). */
  cx: number;
  cy: number;
  /** Zoom ≥ 1 (1 = whole frame). */
  zoom: number;
}

export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const NEUTRAL: Framing = { cx: 0.5, cy: 0.5, zoom: 1 };
/** Visible height ≈ this many face heights (face + torso). */
export const FACE_HEIGHTS = 4;
export const MAX_ZOOM = 2.5;

/** Where the crop should be for a face (head-and-shoulders, face in the upper third). */
export function framingFor(face: FaceBox | null): Framing {
  if (!face || face.h <= 0) return NEUTRAL;
  const zoom = Math.max(1, Math.min(MAX_ZOOM, 1 / (face.h * FACE_HEIGHTS)));
  const fx = face.x + face.w / 2;
  const fy = face.y + face.h / 2;
  // Put the face about a third from the top of the crop: centre lower than the face.
  return { cx: fx, cy: fy + 0.5 / zoom - 1 / (3 * zoom), zoom };
}

/** Critically damped spring toward a target (no overshoot), per component. */
export class CritSpring {
  v = 0;
  constructor(
    public x: number,
    public omega = 4,
  ) {}
  step(target: number, dt: number): number {
    // Exact solution of x'' = −2ωx' − ω²(x − target) over dt.
    const w = this.omega;
    const d = this.x - target;
    const e = Math.exp(-w * dt);
    const c = this.v + w * d;
    this.x = target + (d + c * dt) * e;
    this.v = (this.v - w * c * dt) * e;
    return this.x;
  }
}

/** Smooths framings over time; holds the last framing briefly when the face is lost. */
export class AutoFramer {
  private sx = new CritSpring(0.5);
  private sy = new CritSpring(0.5);
  private sz = new CritSpring(1);
  private target: Framing = NEUTRAL;
  private lostFor = 0;
  /** After this long without a face, ease back to the whole frame (s). */
  static readonly LOST_S = 2;

  setFace(face: FaceBox | null): void {
    if (face) {
      this.target = framingFor(face);
      this.lostFor = 0;
    }
  }

  step(dt: number, faceSeen: boolean): Framing {
    if (!faceSeen) {
      this.lostFor += dt;
      if (this.lostFor > AutoFramer.LOST_S) this.target = NEUTRAL;
    }
    return {
      cx: this.sx.step(this.target.cx, dt),
      cy: this.sy.step(this.target.cy, dt),
      zoom: this.sz.step(this.target.zoom, dt),
    };
  }

  get current(): Framing {
    return { cx: this.sx.x, cy: this.sy.x, zoom: this.sz.x };
  }
}

/**
 * Source rect (video px) for drawing a w×h video cover-fit into a rect of aspect `aspect`, cropped to
 * a framing and kept inside the video.
 */
export function cropRect(
  vw: number,
  vh: number,
  aspect: number,
  f: Framing,
): { x: number; y: number; w: number; h: number } {
  // Cover crop at zoom 1.
  let w = vw;
  let h = vw / aspect;
  if (h > vh) {
    h = vh;
    w = vh * aspect;
  }
  const z = Math.max(1, f.zoom);
  w /= z;
  h /= z;
  const x = Math.min(vw - w, Math.max(0, f.cx * vw - w / 2));
  const y = Math.min(vh - h, Math.max(0, f.cy * vh - h / 2));
  return { x, y, w, h };
}
