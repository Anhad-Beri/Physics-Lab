import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { store } from '../core/store';
import { NullPipeline, Recorder, type RecordOptions, type RecordPipeline } from '../recording/recorder';
import { AppPipeline } from '../recording/appPipeline';
import { ChunkStore } from '../recording/chunkStore';
import type { App } from './App';

/** Countdown number on the HTML overlay (0 = none). Not recorded. */
export const countdownN = signal(0);

export function currentRecordOptions(): RecordOptions {
  const r = settings.value.recording;
  return { preset: r.preset, layout: r.layout, captions: r.captions, countdown: r.countdown };
}

/**
 * Recorder wiring (spec 06 §1): record toggle (F9 / Ctrl+R / button), recordStart (from preflight),
 * recordPause, store mirror, elapsed timer. The encoder pipeline is pluggable (`app.makePipeline`).
 */
export function setupRecorder(app: App): Recorder {
  const rec = new Recorder({
    pipeline: () => (app.lastPipeline = app.makePipeline?.() ?? new NullPipeline()),
    now: () => performance.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
  rec.onState = (state, prev) => {
    store.recorder.value = state;
    app.bus.emit('record:state', { state, prev });
    if (state === 'review' && rec.error) app.toast(`Recording problem: ${rec.error}`, 'warn');
    if (state === 'idle' && prev === 'recording' && rec.error)
      app.toast(`Couldn't start recording: ${rec.error}`, 'warn');
  };
  rec.onCountdown = (n) => (countdownN.value = n);
  app.recorder = rec;
  if (!app.chunkStore && typeof indexedDB !== 'undefined') app.chunkStore = new ChunkStore();
  // Real encoder in the browser; NullPipeline in node tests (no DOM).
  if (!app.makePipeline && typeof document !== 'undefined')
    app.makePipeline = () =>
      new AppPipeline(app, {
        force: app.forcePipeline ?? undefined,
        store: app.chunkStore,
        elapsed: () => rec.elapsedMs,
      });

  const start = (opts?: Partial<RecordOptions>) => {
    const o = { ...currentRecordOptions(), ...(app.lastPreflight as Partial<RecordOptions> | null), ...opts };
    rec.begin(o);
  };
  app.commands.register({
    name: 'record',
    label: 'Record / stop',
    keys: ['F9', 'Ctrl+R'],
    run: (args) => {
      switch (rec.toggleAction()) {
        case 'stop':
          void rec.stop();
          break;
        case 'cancel':
          rec.cancelCountdown();
          break;
        case 'start':
          if (rec.state === 'review') rec.close();
          // Test/automation callers can pass options to skip the preflight.
          if (args && Object.keys(args).length) start(args as Partial<RecordOptions>);
          else if (settings.value.recording.skipPreflight || !app.commands.has('preflight')) start();
          else app.commands.run('preflight');
          break;
      }
    },
  });
  app.commands.register({
    name: 'recordStart',
    label: 'Start recording',
    run: (args) => start(args as Partial<RecordOptions>),
  });
  app.commands.register({ name: 'stop', label: 'Stop recording', run: () => void rec.stop() });
  app.commands.register({
    name: 'recordPause',
    label: 'Pause / resume recording',
    run: () => rec.togglePause(),
  });
  app.escapeHandlers.unshift(() => {
    if (rec.state !== 'countdown') return false;
    rec.cancelCountdown();
    return true;
  });
  // Best effort: write what we have when the page goes away mid-take (crash safety).
  if (typeof window !== 'undefined')
    window.addEventListener('pagehide', () => {
      if (rec.state === 'recording' || rec.state === 'paused') void app.chunkStore?.flush(rec.elapsedMs);
    });
  let lastPush = 0;
  app.hooks.output.push((now) => {
    if (now - lastPush < 200) return;
    lastPush = now;
    if (rec.state === 'recording' || rec.state === 'paused') store.recordElapsed.value = rec.elapsedMs;
  });
  return rec;
}

export type { RecordPipeline };
