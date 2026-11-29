import type { FaceDetector } from '@mediapipe/tasks-vision';
import { store } from '../core/store';
import { STAGE_H, STAGE_W } from '../core/units';
import { videoToStage } from '../media/camera';
import { MicManager } from '../media/mic';
import { VISION_ASSETS } from '../vision/assets';
import type { Layer } from '../render/renderer';
import type { App } from '../app/App';
import { settings } from '../core/settings';
import { SoundRings, drawSoundRings } from './soundRings';

/** Lazy FaceDetector from local assets (GPU → CPU). */
async function createFaceDetector(): Promise<FaceDetector> {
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
}

export interface SoundFeature {
  rings: SoundRings;
  mic: MicManager;
  on: boolean;
  set(on: boolean): Promise<boolean>;
}

/** Sound waves from the teacher's mouth (spec 01 §5.6): mic level/pitch → rings, recorded. */
export function setupSound(app: App): SoundFeature {
  const rings = new SoundRings();
  const mic = app.mic ?? (app.mic = new MicManager());
  let face: FaceDetector | null = null;
  let faceLoading = false;
  let frameN = 0;
  let lastVT = -1;
  const feature: SoundFeature = {
    rings,
    mic,
    on: false,
    async set(on: boolean) {
      if (on === feature.on) return true;
      if (!on) {
        feature.on = false;
        store.sound.value = false;
        mic.release('sound');
        rings.clear();
        return true;
      }
      const ok = await mic.acquire('sound');
      if (!ok) {
        app.toast('🎤 Microphone blocked: sound waves and recorded audio need mic access', 'warn');
        return false;
      }
      feature.on = true;
      store.sound.value = true;
      return true;
    },
  };

  const loadFace = () => {
    if (face || faceLoading || !app.camera?.ready) return;
    faceLoading = true;
    createFaceDetector()
      .then((f) => (face = f))
      .catch((e) => console.warn('[sound] face detector unavailable', e))
      .finally(() => (faceLoading = false));
  };

  app.hooks.audio.push((now, rawDt) => {
    // Rings expand at the sim speed in slow motion (setting); the mic itself is live.
    const scale = settings.value.physics.ringsFollowSlowmo ? (app.clock.paused ? 0 : app.clock.timeScale) : 1;
    const realDt = rawDt * scale;
    if (!feature.on) {
      if (rings.rings.length) rings.update(now, realDt / 1000);
      return;
    }
    const sampled = mic.sample();
    rings.update(
      now,
      realDt / 1000,
      sampled ? { td: mic.td, fd: mic.fd, sampleRate: mic.sampleRate, fftSize: 2048 } : undefined,
    );
    // Mouth tracking every 4th camera frame.
    const cam = app.camera;
    if (!cam?.ready) return;
    loadFace();
    const v = cam.video;
    if (!face || v.currentTime === lastVT || frameN++ % 4 !== 0) return;
    lastVT = v.currentTime;
    try {
      const d = face.detectForVideo(v, now).detections?.[0];
      const k = d?.keypoints?.[3];
      if (k) {
        const p = videoToStage(k.x, k.y, cam.size, { w: STAGE_W, h: STAGE_H }, app.mirror);
        rings.setMouth(p, now);
      }
    } catch {
      /* a failed detection just keeps the last mouth position */
    }
  });

  const layer: Layer = {
    name: 'sound',
    order: 75,
    enabled: () => feature.on || rings.rings.length > 0,
    draw(c, f) {
      drawSoundRings(c, rings, app.now, f.rc.theme.accent);
    },
  };
  app.addLayer(layer);

  app.commands.register({
    name: 'sound',
    label: 'Sound waves (microphone)',
    run: (args) => {
      const v = args?.on;
      void feature.set(v === undefined || v === 'toggle' ? !feature.on : !!v);
    },
  });
  app.sound = feature;
  return feature;
}
