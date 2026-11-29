import { signal } from '@preact/signals';
import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { BackgroundProcessor, type BackgroundMode } from '../render/segmentation';
import { getSegmenter } from '../vision/segmenter';
import type { App } from './App';

export const BACKGROUND_MODES: BackgroundMode[] = ['camera', 'blur', 'replace', 'remove', 'theme'];
export const BACKGROUND_LABELS: Record<BackgroundMode, string> = {
  camera: '📷 Camera as is',
  blur: '🌫 Blur background',
  replace: '🖼 Replace background',
  remove: '✂️ Remove background',
  theme: '🎨 Theme (no camera)',
};

/** Current background mode (scene field) and its optional replacement image ("asset:<hash>"). */
export const background = signal<{ mode: BackgroundMode; image?: string }>({ mode: 'camera' });

export interface SegmentationApi {
  processor: BackgroundProcessor | null;
  state: 'idle' | 'loading' | 'ready' | 'failed';
  frames: number;
}

/**
 * Segmentation backgrounds (spec 07 §2): blur / replace / remove the room behind the teacher with the
 * selfie segmenter (local model), every frame or every other frame at a lower resolution in
 * performance mode. Falls back to the raw camera if the model can't load. Recorded (the processed
 * camera feeds the compositor), stored per scene.
 */
export function setupSegmentation(app: App): SegmentationApi {
  const api: SegmentationApi = { processor: null, state: 'idle', frames: 0 };
  let seg: ImageSegmenter | null = null;
  let lastTs = 0;
  let warned = false;

  const ensure = () => {
    if (api.state !== 'idle') return;
    api.state = 'loading';
    getSegmenter()
      .then((s) => {
        seg = s;
        api.state = 'ready';
      })
      .catch((e) => {
        api.state = 'failed';
        console.warn('[segmentation] model failed to load', e);
        if (!warned) app.toast('Background effects unavailable on this device: showing the camera', 'warn');
        warned = true;
      });
  };

  const set = (mode: BackgroundMode, image?: string, mutate = true) => {
    if (mutate) app.beforeMutate?.(`background ${mode}`);
    background.value = { mode, ...(image ? { image } : {}) };
    if (mode === 'blur' || mode === 'replace' || mode === 'remove') ensure();
  };
  app.commands.register({
    name: 'background',
    label: 'Camera background',
    run: (a) => {
      const m = String(a?.mode ?? a?.name ?? '') as BackgroundMode;
      if (!BACKGROUND_MODES.includes(m)) {
        app.toast(`Backgrounds: ${BACKGROUND_MODES.join(', ')}`, 'info');
        return false;
      }
      set(m, typeof a?.image === 'string' ? a.image : undefined);
      app.toast(BACKGROUND_LABELS[m]);
      return true;
    },
  });
  app.bus.on('scene:load', () => {
    const b = app.scene?.background;
    set((b?.mode as BackgroundMode) ?? 'camera', b?.image, false);
  });

  app.hooks.frame.push((f) => {
    const mode = background.value.mode;
    if (mode === 'camera' || !f.video) return;
    if (mode === 'theme') {
      f.video = null;
      return;
    }
    if (api.state !== 'ready' || !seg) return;
    const video = f.video;
    const vw = f.videoSize?.w ?? 1280;
    const vh = f.videoSize?.h ?? 720;
    const p = (api.processor ??= new BackgroundProcessor());
    api.frames++;
    const every = app.perf.segmentationEvery ?? 1;
    if (api.frames % every === 0 || !p.ready) {
      const t0 = performance.now();
      try {
        const input = p.prepareInput(video, vw, vh, app.perf.segmentationSize ?? 256);
        lastTs = Math.max(lastTs + 1, Math.round(t0));
        const res = seg.segmentForVideo(input, lastTs);
        const m = res.confidenceMasks?.[0];
        if (m) p.setMask(m.getAsFloat32Array(), m.width, m.height);
        res.close();
      } catch (e) {
        if (!warned) console.warn('[segmentation] failed', e);
        warned = true;
      }
      p.lastMs = performance.now() - t0;
    }
    if (!p.ready) return;
    const img = background.value.image ? app.boards?.image(background.value.image) : null;
    f.video = p.compose(video, vw, vh, mode, img ?? null, img?.naturalWidth ?? 0, img?.naturalHeight ?? 0);
    f.videoSize = { w: p.width, h: p.height };
    if (mode === 'remove') f.ext.cameraCutout = true;
  });
  app.segmentation = api;
  return api;
}
