import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { GROUND_Y, STAGE_W } from '../core/units';
import { wrapLines, type Cue } from '../recording/captions';
import { LiveCaptions } from '../recording/liveCaptions';
import type { Layer } from '../render/renderer';
import { speechCtor, type RecognizerCtor } from '../voice/voiceSource';
import { voiceHeard, voiceSuspended } from './voiceSetup';
import type { App } from './App';

/** The finished take's caption cues (review / export). */
export const takeCaptions = signal<Cue[] | null>(null);

/**
 * Live captions (spec 06 §5): when the take's captions option is on and Web Speech exists, a second
 * recognizer (interim results on) runs during recording. Voice commands are fed from it meanwhile.
 * Burned-in captions draw the current phrase on the stage, so they are recorded.
 */
export function setupCaptions(app: App, Ctor: RecognizerCtor | null = speechCtor()): LiveCaptions {
  const cap = new LiveCaptions(Ctor, () => app.recorder?.elapsedMs ?? 0);
  cap.onFinal = (text) => voiceHeard(app, text);
  const stop = () => {
    if (!cap.active) return;
    cap.stop();
    voiceSuspended.value = false;
  };

  app.bus.on('record:state', ({ state, prev }) => {
    if (state === 'recording' && (prev === 'countdown' || prev === 'idle')) {
      takeCaptions.value = null;
      const want = app.recorder?.options?.captions ?? settings.value.recording.captions;
      if (want && cap.supported) {
        voiceSuspended.value = true;
        if (!cap.start(settings.value.voice.language)) voiceSuspended.value = false;
      }
    }
    cap.muted = state === 'paused';
    if ((state === 'finalizing' || state === 'review' || state === 'idle') && prev !== 'review') {
      const had = cap.active || cap.collector.list.length > 0;
      stop();
      if (state !== 'idle' && had) takeCaptions.value = [...cap.collector.list];
    }
  });

  const layer: Layer = {
    name: 'liveCaptions',
    order: 112,
    enabled: () =>
      settings.value.recording.burnInCaptions &&
      app.recorder?.state === 'recording' &&
      !!cap.collector.textAt(app.recorder.elapsedMs),
    draw(g) {
      const text = cap.collector.textAt(app.recorder?.elapsedMs ?? 0);
      drawBurnIn(g, text, app.renderCtx().bigText);
    },
  };
  app.addLayer(layer);
  return cap;
}

/** Bottom-centre caption box above the floor strip: the last 2 lines of the phrase. */
export function drawBurnIn(g: CanvasRenderingContext2D, text: string, big = false): void {
  const lines = wrapLines(text).slice(-2);
  if (!lines.length) return;
  const size = big ? 36 : 30;
  g.save();
  g.font = `600 ${size}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = Math.min(STAGE_W - 80, Math.max(...lines.map((l) => g.measureText(l).width)) + 40);
  const lh = size * 1.3;
  const h = lines.length * lh + 16;
  const y = GROUND_Y - 16 - h;
  g.fillStyle = 'rgba(0,0,0,0.72)';
  g.beginPath();
  g.roundRect?.(STAGE_W / 2 - w / 2, y, w, h, 10);
  g.fill();
  g.fillStyle = '#fff';
  lines.forEach((l, i) => g.fillText(l, STAGE_W / 2, y + 8 + lh * (i + 0.5)));
  g.restore();
}
