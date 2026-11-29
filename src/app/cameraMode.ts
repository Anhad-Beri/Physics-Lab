import { store } from '../core/store';
import { CameraManager } from '../media/camera';
import { CameraHandSource } from '../input/sources/CameraHandSource';
import type { App } from './App';

export type CameraStartResult = 'ok' | 'denied' | 'error' | 'no-tracking';

/**
 * Camera mode: start the shared webcam, load HandLandmarker from local assets (GPU → CPU) and add the
 * camera hand source. Failures fall back to mouse mode with a toast (spec 09 §6).
 */
/** Start just the webcam (no hand tracking), e.g. for the preflight preview in mouse mode. */
export async function ensureCamera(app: App): Promise<boolean> {
  if (app.camera?.ready) return true;
  if (!app.camera) {
    app.camera = new CameraManager();
    document.body.appendChild(app.camera.video);
  }
  return app.camera.start();
}

export async function startCameraMode(app: App): Promise<CameraStartResult> {
  if (!app.camera) {
    app.camera = new CameraManager();
    document.body.appendChild(app.camera.video);
    app.camera.onEnd(() => {
      stopCameraMode(app);
      if (app.onCameraFailed) app.onCameraFailed('ended');
      else app.toast('📷 Camera disconnected: switched to mouse mode', 'warn');
    });
  }
  const ok = await app.camera.start();
  if (!ok) {
    store.inputMode.value = 'mouse';
    const denied = app.camera.state === 'denied';
    if (app.onCameraFailed) {
      app.onCameraFailed(denied ? 'denied' : 'error');
      return denied ? 'denied' : 'error';
    }
    app.toast(
      denied ? '📷 Camera permission denied: using mouse mode' : `📷 Camera unavailable: using mouse mode`,
      'warn',
    );
    return denied ? 'denied' : 'error';
  }
  store.inputMode.value = 'camera';
  if (!app.hands) {
    const input = app.input!;
    app.hands = new CameraHandSource({
      video: app.camera.video,
      settings: input.settings,
      mirror: () => app.mirror,
      palmSign: () => app.palmSign,
      minIntervalMs: () => app.detectIntervalMs,
      isGrabbing: (id) => input.grab.grabs.has(id),
      maxHands: () => app.maxHands,
    });
    const ready = await app.hands.init();
    if (!ready) {
      app.hands = null;
      store.inputMode.value = 'mouse';
      if (app.onCameraFailed) app.onCameraFailed('no-tracking');
      else app.toast('✋ Hand tracking unavailable: the camera shows, use the mouse to interact', 'warn');
      return 'no-tracking';
    }
    input.addSource(app.hands);
  }
  return 'ok';
}

export function stopCameraMode(app: App): void {
  if (app.hands) {
    app.input?.removeSource(app.hands);
    app.hands = null;
  }
  app.camera?.stop();
  store.inputMode.value = 'mouse';
}
