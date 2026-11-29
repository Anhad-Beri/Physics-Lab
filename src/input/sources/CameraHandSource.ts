import type { HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { Vec, Vec3 } from '../../core/types';
import { dist } from '../../core/math';
import { STAGE_H, STAGE_W } from '../../core/units';
import { VISION_ASSETS } from '../../vision/assets';
import { videoToStage } from '../../media/camera';
import { classifyPose, handCursor, handFeatures, palmFacing } from '../handPose';
import type { HandFrame, HandSource, Pose, PoseScores } from '../types';
import type { GestureSettings } from '../gestureSettings';

import { OneEuro2D } from '../oneEuro';

interface Slot {
  id: string;
  cursor: Vec;
  landmarks: Vec3[];
  lastSeen: number;
  pinching: boolean;
  frame: HandFrame | null;
  euro?: OneEuro2D;
}

export interface CameraHandOptions {
  video: HTMLVideoElement;
  settings: GestureSettings;
  mirror: () => boolean;
  /** Calibrated palm-facing sign (onboarding). */
  palmSign: () => number;
  /** Minimum ms between detections (performance mode lowers detection fps). */
  minIntervalMs?: () => number;
  /** Is a hand currently grabbing something (stronger smoothing α)? */
  isGrabbing?: (id: string) => boolean;
  /** Max hands to track (settings). */
  maxHands?: () => number;
}

export type LandmarkerState = 'idle' | 'loading' | 'ready' | 'failed';

/** Load HandLandmarker from local assets (GPU first, CPU fallback). */
export async function createHandLandmarker(): Promise<{
  landmarker: HandLandmarker;
  delegate: 'GPU' | 'CPU';
}> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(VISION_ASSETS.wasmRoot);
  const make = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: VISION_ASSETS.handModel, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  try {
    return { landmarker: await make('GPU'), delegate: 'GPU' };
  } catch {
    return { landmarker: await make('CPU'), delegate: 'CPU' };
  }
}

/**
 * MediaPipe hands → HandFrames in stage coordinates (spec 02 §1–2): mirrored cover-fit mapping,
 * greedy slot matching, EMA smoothing, cursor and pose per hand.
 */
export class CameraHandSource implements HandSource {
  readonly kind = 'camera' as const;
  state: LandmarkerState = 'idle';
  delegate: 'GPU' | 'CPU' | null = null;
  error: string | null = null;
  /** Last detection cost (ms) for performance mode. */
  detectMs = 0;
  detections = 0;
  private landmarker: HandLandmarker | null = null;
  private slots: Slot[] = [];
  /** Recent detection scores (preflight hand-tracking check), last 3 s. */
  readonly scoreLog: { t: number; score: number }[] = [];
  private lastVideoTime = -1;
  private lastDetect = 0;
  private nextSlot = 0;

  constructor(private o: CameraHandOptions) {}

  async init(retries = 2): Promise<boolean> {
    this.state = 'loading';
    for (let i = 0; i <= retries; i++) {
      try {
        const r = await createHandLandmarker();
        this.landmarker = r.landmarker;
        this.delegate = r.delegate;
        this.state = 'ready';
        return true;
      } catch (e) {
        this.error = (e as Error)?.message ?? String(e);
        await new Promise((res) => setTimeout(res, 500 * 2 ** i));
      }
    }
    this.state = 'failed';
    return false;
  }

  poll(now: number): HandFrame[] {
    const v = this.o.video;
    if (this.state === 'ready' && this.landmarker && v.readyState >= 2 && v.videoWidth > 0) {
      const minI = this.o.minIntervalMs?.() ?? 0;
      if (v.currentTime !== this.lastVideoTime && now - this.lastDetect >= minI) {
        this.lastVideoTime = v.currentTime;
        this.lastDetect = now;
        const t0 = performance.now();
        let res: HandLandmarkerResult | null = null;
        try {
          res = this.landmarker.detectForVideo(v, now);
        } catch (e) {
          this.error = (e as Error)?.message ?? String(e);
        }
        this.detectMs = performance.now() - t0;
        this.detections++;
        if (res) this.ingest(res, now, { w: v.videoWidth, h: v.videoHeight });
      }
    }
    // Hands seen recently (camera runs at ~30 fps, the loop at 60): absent ones time out in the recognizer.
    return this.slots.filter((s) => now - s.lastSeen < 120 && s.frame).map((s) => s.frame!);
  }

  /** Feed a detection result (also used by tests with synthetic results). */
  ingest(res: HandLandmarkerResult, now: number, video: { w: number; h: number }): void {
    const mirror = this.o.mirror();
    const dets = res.landmarks.map((lms, i) => {
      const pts: Vec3[] = lms.map((p) => {
        const s = videoToStage(p.x, p.y, video, { w: STAGE_W, h: STAGE_H }, mirror);
        return { x: s.x, y: s.y, z: p.z * video.w };
      });
      const label = res.handedness[i]?.[0]?.categoryName as 'Left' | 'Right' | undefined;
      // MediaPipe assumes a mirrored selfie image; our preview mirrors, so the label already matches
      // the teacher's real hand when mirrored and must be flipped otherwise.
      const handedness = mirror ? label : label === 'Left' ? 'Right' : label === 'Right' ? 'Left' : undefined;
      const score = res.handedness[i]?.[0]?.score ?? 1;
      return { pts, handedness, score };
    });
    this.match(dets, now);
  }

  private match(dets: { pts: Vec3[]; handedness?: 'Left' | 'Right'; score: number }[], now: number): void {
    const s = this.o.settings;
    const used = new Set<number>();
    const pairs: { si: number; di: number; d: number }[] = [];
    const cursors = dets.map((d) => d.pts[8]);
    this.slots.forEach((slot, si) =>
      cursors.forEach((c, di) => pairs.push({ si, di, d: dist(slot.cursor, c) })),
    );
    pairs.sort((a, b) => a.d - b.d);
    const assigned = new Map<number, number>();
    for (const p of pairs) {
      if (assigned.has(p.si) || used.has(p.di)) continue;
      if (p.d > 400) continue;
      assigned.set(p.si, p.di);
      used.add(p.di);
    }
    dets.forEach((_, di) => {
      if (used.has(di) || this.slots.length >= (this.o.maxHands?.() ?? 2)) return;
      this.slots.push({
        id: `cam${this.nextSlot++ % 2}`,
        cursor: cursors[di],
        landmarks: dets[di].pts,
        lastSeen: now,
        pinching: false,
        frame: null,
      });
      assigned.set(this.slots.length - 1, di);
      used.add(di);
    });
    for (const [si, di] of assigned) {
      const slot = this.slots[si];
      const det = dets[di];
      this.scoreLog.push({ t: now, score: det.score });
      while (this.scoreLog.length && now - this.scoreLog[0].t > 3000) this.scoreLog.shift();
      const fresh = now - slot.lastSeen > 250;
      // Landmarks α = 0.5 for classification.
      slot.landmarks = fresh ? det.pts : det.pts.map((p, i) => ema3(slot.landmarks[i] ?? p, p, 0.5));
      const f = handFeatures(slot.landmarks);
      const rawF = handFeatures(det.pts);
      const { pose, scores } = classifyPose(f, {
        pinchOn: s.pinchOn,
        pinchOff: s.pinchOn + s.pinchHysteresis,
        wasPinching: slot.pinching,
      });
      slot.pinching = pose === 'pinch';
      const target = handCursor(det.pts, rawF.pinchRatio);
      if (s.oneEuro) {
        // One-Euro: steady when still, responsive when fast (spec 09 §1 smoothing).
        slot.euro ??= new OneEuro2D();
        slot.euro.set(s.euroMinCutoff, s.euroBeta);
        if (fresh) slot.euro.reset();
        slot.cursor = slot.euro.filter(target, now);
      } else {
        const alpha = this.o.isGrabbing?.(slot.id) ? s.emaGrab : s.emaIdle;
        slot.cursor = fresh
          ? target
          : {
              x: slot.cursor.x + (target.x - slot.cursor.x) * alpha,
              y: slot.cursor.y + (target.y - slot.cursor.y) * alpha,
            };
      }
      slot.lastSeen = now;
      slot.frame = {
        id: slot.id,
        source: 'camera',
        cursor: { ...slot.cursor },
        pinchRatio: rawF.pinchRatio,
        landmarks: slot.landmarks,
        pose: pose as Pose,
        poseScores: scores as PoseScores,
        palmFacing: palmFacing(f, det.handedness, this.o.palmSign()),
        handedness: det.handedness,
        confidence: det.score,
        tips: [
          { x: det.pts[4].x, y: det.pts[4].y },
          { x: det.pts[8].x, y: det.pts[8].y },
        ],
      };
    }
    // Drop slots gone for a long time.
    this.slots = this.slots.filter((sl) => now - sl.lastSeen < 2000);
  }

  dispose(): void {
    try {
      this.landmarker?.close();
    } catch {}
    this.landmarker = null;
    this.state = 'idle';
  }
}

const ema3 = (a: Vec3, b: Vec3, k: number): Vec3 => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  z: a.z + (b.z - a.z) * k,
});
