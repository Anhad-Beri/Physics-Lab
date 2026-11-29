import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { VISION_ASSETS } from './assets';

let shared: Promise<ImageSegmenter> | null = null;

/** Lazy, shared selfie ImageSegmenter from local assets (GPU → CPU). Rejects when it can't load. */
export function getSegmenter(): Promise<ImageSegmenter> {
  shared ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(VISION_ASSETS.wasmRoot);
    const make = (delegate: 'GPU' | 'CPU') =>
      ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: VISION_ASSETS.segmenterModel, delegate },
        runningMode: 'VIDEO',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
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
