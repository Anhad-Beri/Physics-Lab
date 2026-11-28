// Local MediaPipe asset paths (downloaded by `npm run models`). Never load from a CDN at runtime.
const base = import.meta.env.BASE_URL ?? '/';

export const VISION_ASSETS = {
  wasmRoot: `${base}wasm`,
  handModel: `${base}models/hand_landmarker.task`,
  faceModel: `${base}models/blaze_face_short_range.tflite`,
  segmenterModel: `${base}models/selfie_segmenter.tflite`,
} as const;
