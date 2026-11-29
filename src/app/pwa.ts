import { VISION_ASSETS } from '../vision/assets';
import type { App } from './App';

const READY_KEY = 'livelab.offlineReady';

/** Files to warm into the versioned runtime cache so hand tracking works offline after the first load. */
export function visionWarmList(): string[] {
  const models: string[] = [VISION_ASSETS.handModel, VISION_ASSETS.faceModel, VISION_ASSETS.segmenterModel];
  return models.concat(
    ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'].map((f) => `${VISION_ASSETS.wasmRoot}/${f}`),
  );
}

/** Register the service worker (production builds); toast "Offline ready" the first time. */
export async function setupPwa(app: App): Promise<void> {
  if (import.meta.env.DEV || import.meta.env.MODE === 'test' || !('serviceWorker' in navigator)) return;
  try {
    const { registerSW } = await import('virtual:pwa-register');
    registerSW({
      immediate: true,
      onOfflineReady() {
        // Warm the vision cache in the background (cache-first runtime route in the SW).
        const idle = (cb: () => void) =>
          'requestIdleCallback' in window ? requestIdleCallback(cb) : setTimeout(cb, 2000);
        idle(() => {
          for (const u of visionWarmList()) void fetch(u).catch(() => {});
        });
        if (localStorage.getItem(READY_KEY) !== '1') {
          localStorage.setItem(READY_KEY, '1');
          app.toast('✅ Offline ready: LiveLab now works without internet', 'success');
        }
      },
      onRegisterError(e) {
        console.warn('[pwa] service worker registration failed', e);
      },
    });
  } catch (e) {
    console.warn('[pwa] unavailable', e);
  }
}
