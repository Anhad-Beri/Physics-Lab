import { signal } from '@preact/signals';
import { formatDiagnostics, installLogCapture, logRing } from '../core/diagnostics';
import { exportSettings, settings } from '../core/settings';
import { store } from '../core/store';
import { webCodecsAvailable } from '../recording/encoderMp4';
import type { App } from './App';
import { startCameraMode } from './cameraMode';

/** A persistent banner above the stage (HTML), e.g. "hand tracking unavailable". */
export const banner = signal<{ text: string; action?: { label: string; command: string } } | null>(null);

export const APP_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? '0.1.0';

export function diagnosticsText(app: App): string {
  return formatDiagnostics({
    version: APP_VERSION,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node',
    settings: JSON.parse(exportSettings(false)),
    state: {
      inputMode: store.inputMode.value,
      camera: app.camera?.state ?? 'off',
      handTracking: app.hands ? `${app.hands.state} (${app.hands.delegate ?? '?'})` : 'off',
      mic: app.mic?.state ?? 'off',
      recorder: app.recorder?.state ?? 'none',
      perfMode: store.perfMode.value,
      fps: store.fps.value,
      frameMs: Math.round(app.stats.frameMs * 10) / 10,
      things: app.lab.things.length,
      disabledThings: app.lab.disabled.size,
      renderErrors: app.renderer.errors,
    },
    features: {
      webCodecs: typeof window !== 'undefined' && webCodecsAvailable(),
      mediaRecorder: typeof MediaRecorder !== 'undefined',
      indexedDB: typeof indexedDB !== 'undefined',
      speechRecognition:
        typeof window !== 'undefined' &&
        ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window),
      offscreenCanvas: typeof OffscreenCanvas !== 'undefined',
    },
    logs: logRing.last(50),
  });
}

/**
 * Error recovery (spec 09 §6): log capture, Copy diagnostics, Retry camera, device changes, hand
 * tracking banner, beforeunload guard while recording or with unsaved changes.
 */
export function setupRobustness(app: App): void {
  installLogCapture();
  app.commands.register({
    name: 'copyDiagnostics',
    label: 'Copy diagnostics',
    run: () => {
      const text = diagnosticsText(app);
      app.lastDiagnostics = text;
      const done = () => app.toast('📋 Diagnostics copied: paste them into your bug report', 'success');
      if (navigator.clipboard?.writeText)
        navigator.clipboard
          .writeText(text)
          .then(done, () => app.toast('Copy failed: diagnostics are in the console', 'warn'));
      else done();
      console.info('[diagnostics]\n' + text);
    },
  });
  const retry = async () => {
    banner.value = null;
    const r = await startCameraMode(app);
    if (r === 'no-tracking')
      banner.value = {
        text: '✋ Hand tracking unavailable: use the mouse (the camera still records)',
        action: { label: 'Retry', command: 'retryCamera' },
      };
    else if (r === 'ok') app.toast('📷 Camera on', 'success');
  };
  app.commands.register({ name: 'retryCamera', label: 'Retry camera', run: () => void retry() });
  app.onCameraFailed = (why) => {
    if (why === 'no-tracking')
      banner.value = {
        text: '✋ Hand tracking unavailable: use the mouse (the camera still records)',
        action: { label: 'Retry', command: 'retryCamera' },
      };
    else
      app.toast(
        why === 'denied'
          ? '📷 Camera permission denied: using mouse mode'
          : why === 'ended'
            ? '📷 Camera disconnected: switched to mouse mode'
            : '📷 Camera unavailable: using mouse mode',
        'warn',
        { label: 'Retry camera', run: () => void retry() },
      );
  };
  // A camera plugged in while in mouse mode → offer to use it.
  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    const devs = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const hasCam = devs.some((d) => d.kind === 'videoinput');
    if (hasCam && store.inputMode.value === 'mouse' && app.camera && app.camera.state !== 'on')
      app.toast('📷 A camera was connected', 'info', { label: 'Use camera', run: () => void retry() });
  });
  window.addEventListener('beforeunload', (e) => {
    const st = store.recorder.value;
    const recording = st === 'recording' || st === 'paused' || st === 'finalizing' || st === 'countdown';
    if (recording || !store.saved.value) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  void settings; // settings are read through exportSettings
}
