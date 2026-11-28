import { test, expect } from '@playwright/test';

const paths = [
  '/models/hand_landmarker.task',
  '/models/blaze_face_short_range.tflite',
  '/models/selfie_segmenter.tflite',
  '/wasm/vision_wasm_internal.wasm',
  '/wasm/vision_wasm_internal.js',
];

test('MediaPipe models and wasm are served locally', async ({ request }) => {
  for (const p of paths) {
    const res = await request.get(p);
    expect(res.status(), p).toBe(200);
    expect((await res.body()).length, p).toBeGreaterThan(1000);
  }
});
