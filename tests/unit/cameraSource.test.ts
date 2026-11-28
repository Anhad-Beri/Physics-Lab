import { describe, it, expect } from 'vitest';
import type { HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { CameraHandSource } from '../../src/input/sources/CameraHandSource';
import { cloneGestures } from '../../src/input/gestureSettings';
import { coverFit, videoToStage } from '../../src/media/camera';

/** 21 landmarks of an open hand centred at (cx, cy) in normalised video coords. */
function hand(cx: number, cy: number, pinch = false) {
  const pts = Array.from({ length: 21 }, (_, i) => ({
    x: cx + ((i % 5) - 2) * 0.01,
    y: cy - Math.floor(i / 5) * 0.02,
    z: 0,
    visibility: 1,
  }));
  pts[0] = { x: cx, y: cy + 0.08, z: 0, visibility: 1 };
  pts[9] = { x: cx, y: cy, z: 0, visibility: 1 };
  pts[8] = { x: cx + 0.02, y: cy - 0.08, z: 0, visibility: 1 };
  pts[4] = pinch
    ? { x: cx + 0.021, y: cy - 0.079, z: 0, visibility: 1 }
    : { x: cx - 0.06, y: cy - 0.02, z: 0, visibility: 1 };
  return pts;
}

function result(hands: ReturnType<typeof hand>[]): HandLandmarkerResult {
  return {
    landmarks: hands,
    worldLandmarks: hands,
    handedness: hands.map(() => [{ categoryName: 'Right', score: 0.9, index: 0, displayName: 'Right' }]),
    handednesses: [],
  } as unknown as HandLandmarkerResult;
}

describe('camera mapping', () => {
  it('cover-fits and mirrors video into the stage', () => {
    const f = coverFit(1280, 720, 1600, 900);
    expect(f.s).toBeCloseTo(1.25);
    const p = videoToStage(0.25, 0.5, { w: 1280, h: 720 }, { w: 1600, h: 900 }, true);
    expect(p.x).toBeCloseTo(1200);
    expect(p.y).toBeCloseTo(450);
    expect(videoToStage(0.25, 0.5, { w: 1280, h: 720 }, { w: 1600, h: 900 }, false).x).toBeCloseTo(400);
    // 4:3 camera crops top/bottom
    const q = videoToStage(0.5, 0, { w: 640, h: 480 }, { w: 1600, h: 900 }, true);
    expect(q.y).toBeLessThan(0);
  });
});

describe('CameraHandSource', () => {
  const mk = () =>
    new CameraHandSource({
      video: {} as HTMLVideoElement,
      settings: cloneGestures(),
      mirror: () => true,
      palmSign: () => 1,
    });

  it('produces frames in mirrored stage coords and keeps slots stable', () => {
    const src = mk();
    src.ingest(result([hand(0.2, 0.5), hand(0.8, 0.5)]), 0, { w: 1280, h: 720 });
    const frames1 = (src as unknown as { slots: { id: string; cursor: { x: number } }[] }).slots;
    const right = frames1.find((s) => s.cursor.x > 800)!.id; // video x 0.2 → stage right (mirrored)
    // Swap the detection order: matching must keep ids attached to positions.
    src.ingest(result([hand(0.81, 0.5), hand(0.21, 0.5)]), 33, { w: 1280, h: 720 });
    const slots = (src as unknown as { slots: { id: string; cursor: { x: number } }[] }).slots;
    expect(slots.find((s) => s.id === right)!.cursor.x).toBeGreaterThan(800);
  });

  it('computes pinch ratio and pose', () => {
    const src = mk();
    src.ingest(result([hand(0.5, 0.5, true)]), 0, { w: 1280, h: 720 });
    const s = (src as unknown as { slots: { frame: { pinchRatio: number; pose: string } }[] }).slots[0];
    expect(s.frame.pinchRatio).toBeLessThan(0.1);
    expect(s.frame.pose).toBe('pinch');
  });
});
