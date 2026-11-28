import { classifyPose, handCursor, handFeatures, palmFacing } from '../handPose';
import { synthHand, type FakeHandSpec } from '../synthHand';
import type { GestureSettings } from '../gestureSettings';
import type { HandFrame, HandSource } from '../types';

/**
 * Plays scripted hand frames through the same feature/pose pipeline as the camera (spec 02 §7).
 * Each element of `frames` is the list of hands visible in that video frame.
 */
export class FakeHandSource implements HandSource {
  readonly kind = 'fake' as const;
  private frames: FakeHandSpec[][] = [];
  private fps = 30;
  private start = -1;
  private pinching = new Map<string, boolean>();
  /** Clock used to index frames; tests may advance it manually. */
  clock: () => number = () => performance.now();

  constructor(
    private settings: GestureSettings,
    private palmSign: () => number = () => 1,
  ) {}

  play(frames: FakeHandSpec[][], fps = 30): void {
    this.frames = frames;
    this.fps = fps;
    this.start = -1;
  }

  get playing(): boolean {
    return this.frames.length > 0 && (this.start < 0 || this.index(this.clock()) < this.frames.length);
  }

  private index(now: number): number {
    return Math.floor(((now - this.start) * this.fps) / 1000);
  }

  poll(now: number): HandFrame[] {
    if (!this.frames.length) return [];
    if (this.start < 0) this.start = now;
    const i = this.index(now);
    if (i >= this.frames.length) {
      this.frames = [];
      return [];
    }
    return this.frames[i].map((spec, k) => this.toFrame(spec, `fake${k}`));
  }

  toFrame(spec: FakeHandSpec, id: string): HandFrame {
    const lm = synthHand(spec);
    const f = handFeatures(lm);
    const s = this.settings;
    const was = this.pinching.get(id) ?? false;
    const { pose, scores } = classifyPose(f, {
      pinchOn: s.pinchOn,
      pinchOff: s.pinchOn + s.pinchHysteresis,
      wasPinching: was,
    });
    this.pinching.set(id, pose === 'pinch');
    return {
      id,
      source: 'fake',
      cursor: handCursor(lm, f.pinchRatio),
      pinchRatio: f.pinchRatio,
      landmarks: lm,
      pose,
      poseScores: scores,
      palmFacing: palmFacing(f, spec.handedness ?? 'Right', this.palmSign()),
      handedness: spec.handedness ?? 'Right',
      confidence: 1,
      tips: [
        { x: lm[4].x, y: lm[4].y },
        { x: lm[8].x, y: lm[8].y },
      ],
    };
  }
}
