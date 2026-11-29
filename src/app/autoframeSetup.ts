import type { FaceDetector } from '@mediapipe/tasks-vision';
import { settings } from '../core/settings';
import { AutoFramer, type FaceBox } from '../render/autoframe';
import type { LayoutName } from '../render/layouts';
import { getFaceDetector, visionTs } from '../vision/face';
import type { App } from './App';

const DETECT_MS = 200;
const FRAMED: LayoutName[] = ['teacher', 'side', 'vertical'];

export interface AutoFrameApi {
  framer: AutoFramer;
  /** Feed a face box directly (tests, other detectors). */
  feed(face: FaceBox | null): void;
  state: 'idle' | 'loading' | 'ready' | 'failed';
  detections: number;
}

/**
 * Auto-framing (setting, off by default): FaceDetector at 5 Hz → AutoFramer (critically damped) →
 * the camera crop in the teacher / side / vertical layouts (preview and recording).
 */
export function setupAutoFrame(app: App): AutoFrameApi {
  const framer = new AutoFramer();
  let det: FaceDetector | null = null;
  let lastDetect = -Infinity;
  let lastStep = -1;
  let seen = false;
  const api: AutoFrameApi = {
    framer,
    feed: (face) => {
      framer.setFace(face);
      seen = !!face;
    },
    state: 'idle',
    detections: 0,
  };
  app.hooks.frame.push((f) => {
    if (!settings.value.display.autoFrame) return;
    const name = app.effectiveLayout();
    const cam = app.camera;
    if (FRAMED.includes(name) && cam?.ready) {
      if (api.state === 'idle') {
        api.state = 'loading';
        getFaceDetector()
          .then((d) => {
            det = d;
            api.state = 'ready';
          })
          .catch(() => (api.state = 'failed'));
      }
      if (det && app.now - lastDetect > DETECT_MS) {
        lastDetect = app.now;
        try {
          const b = det.detectForVideo(cam.video, visionTs()).detections?.[0]?.boundingBox;
          const vw = cam.video.videoWidth || 1;
          const vh = cam.video.videoHeight || 1;
          api.feed(b ? { x: b.originX / vw, y: b.originY / vh, w: b.width / vw, h: b.height / vh } : null);
          api.detections++;
        } catch {
          /* video not ready; keep the last framing */
        }
      }
    }
    const dt = lastStep < 0 ? 0 : Math.min(0.1, (app.now - lastStep) / 1000);
    lastStep = app.now;
    f.cameraFraming = framer.step(dt, seen);
  });
  app.autoFrame = api;
  return api;
}
