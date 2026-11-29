import { signal } from '@preact/signals';
import { Compositor } from '../recording/compositor';
import type { App } from './App';

export const OUTPUT_W = 1280;
export const OUTPUT_H = 720;
const FPS = 30;

/** Shared with the popup (same origin) through `window.opener`. */
export interface OutputBridge {
  stream: MediaStream | null;
}
declare global {
  interface Window {
    __livelabOutput?: OutputBridge;
  }
}

export const outputWindowOpen = signal(false);
export const obsGuideOpen = signal(false);

/**
 * Output window (spec 08 §1): a popup at `?output=1` showing only the composited output (1280×720, no
 * UI) for OBS "Window Capture" → Virtual Camera → Zoom / Meet / Teams. The main window composes the
 * output while the popup is open and hands it a `captureStream` through `window.opener`.
 */
export function setupOutputWindow(app: App): { open(): Window | null; close(): void } {
  let win: Window | null = null;
  let comp: Compositor | null = null;
  const bridge: OutputBridge = { stream: null };
  window.__livelabOutput = bridge;

  const stop = () => {
    bridge.stream?.getTracks().forEach((t) => t.stop());
    bridge.stream = null;
    comp = null;
    win = null;
    outputWindowOpen.value = false;
  };

  const open = (): Window | null => {
    if (win && !win.closed) {
      win.focus();
      return win;
    }
    comp = new Compositor(app, OUTPUT_W, OUTPUT_H);
    comp.draw();
    bridge.stream = comp.canvas.captureStream(FPS);
    const url = `${location.pathname}?output=1`;
    win = window.open(url, 'livelab-output', `popup,width=${OUTPUT_W},height=${OUTPUT_H}`);
    if (!win) {
      stop();
      app.toast('The browser blocked the output window: allow pop-ups for LiveLab', 'warn');
      return null;
    }
    outputWindowOpen.value = true;
    return win;
  };

  app.hooks.output.push(() => {
    if (!comp) return;
    if (!win || win.closed) {
      stop();
      return;
    }
    comp.draw();
  });
  window.addEventListener('beforeunload', () => win?.close());

  app.commands.register({
    name: 'outputWindow',
    label: 'Open output window (for OBS / Zoom)',
    run: () => void open(),
  });
  app.commands.register({
    name: 'obsGuide',
    label: 'Use LiveLab in Zoom / Meet / Teams (OBS guide)',
    run: () => (obsGuideOpen.value = true),
  });
  return {
    open,
    close: () => {
      win?.close();
      stop();
    },
  };
}
