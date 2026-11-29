import type { FaceDetector } from '@mediapipe/tasks-vision';
import { VISION_ASSETS } from './assets';

let shared: Promise<FaceDetector> | null = null;
let lastTs = 0;

/** Strictly increasing timestamp for VIDEO-mode detect calls (shared by all users of the detector). */
export function visionTs(): number {
  lastTs = Math.max(lastTs + 1, Math.round(performance.now()));
  return lastTs;
}

/** Lazy, shared FaceDetector from local assets (GPU → CPU). Rejects when the model can't load. */
export function getFaceDetector(): Promise<FaceDetector> {
  shared ??= (async () => {
    const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(VISION_ASSETS.wasmRoot);
    const make = (delegate: 'GPU' | 'CPU') =>
      FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: VISION_ASSETS.faceModel, delegate },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.5,
      });
    try {
      return await make('GPU');
    } catch {
      return make('CPU');
    }
  })();
  shared.catch(() => (shared = null));
  return shared;
}
