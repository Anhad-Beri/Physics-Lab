import { effect, signal } from '@preact/signals';
import type { App } from './App';
import { lesson } from './lessonSetup';
import { stepIndex } from './stepsSetup';

export interface RehearsalSummary {
  durationMs: number;
  /** Scene titles in first-visit order. */
  scenes: string[];
  /** Time spent per scene (ms), same order as `scenes`. */
  sceneMs: number[];
  steps: number;
  lessonScenes: number;
}

export const rehearsal = signal<{ on: boolean; startedAt: number }>({ on: false, startedAt: 0 });
export const rehearsalSummary = signal<RehearsalSummary | null>(null);

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Rehearse mode (spec 05 §7): everything works except recording ("Practice run"); a timer runs and an
 * HTML-only summary shows at the end (duration, scenes visited, steps).
 */
export function setupRehearse(app: App, clock: () => number = nowMs): void {
  let visits: { id: string; title: string; ms: number }[] = [];
  let current: { id: string; since: number } | null = null;
  let steps = 0;
  let lastStep = -1;

  const enter = (id: string, title: string) => {
    const t = clock();
    if (current) {
      const v = visits.find((x) => x.id === current!.id);
      if (v) v.ms += t - current.since;
    }
    if (!visits.some((x) => x.id === id)) visits.push({ id, title, ms: 0 });
    current = { id, since: t };
  };
  const sceneNow = () => {
    const s = app.scene;
    return { id: s?.id ?? 'scene', title: s?.title ?? 'Scene' };
  };

  const start = () => {
    if (rehearsal.value.on) return;
    if (app.recorder && app.recorder.state !== 'idle' && app.recorder.state !== 'review') {
      app.toast('Stop the recording before rehearsing', 'warn');
      return;
    }
    visits = [];
    steps = 0;
    lastStep = stepIndex.value;
    current = null;
    const s = sceneNow();
    enter(s.id, s.title);
    rehearsalSummary.value = null;
    rehearsal.value = { on: true, startedAt: clock() };
    app.toast('🎭 Practice run: recording is off');
  };
  const stop = () => {
    if (!rehearsal.value.on) return;
    const s = sceneNow();
    enter(s.id, s.title);
    rehearsalSummary.value = {
      durationMs: clock() - rehearsal.value.startedAt,
      scenes: visits.map((v) => v.title),
      sceneMs: visits.map((v) => v.ms),
      steps,
      lessonScenes: lesson.value?.scenes.length ?? 1,
    };
    rehearsal.value = { on: false, startedAt: 0 };
  };

  app.bus.on('scene:change', () => {
    if (!rehearsal.value.on) return;
    const s = sceneNow();
    enter(s.id, s.title);
  });
  effect(() => {
    const i = stepIndex.value;
    if (rehearsal.value.on && i > lastStep) steps++;
    lastStep = i;
  });

  app.commands.register({
    name: 'rehearse',
    label: 'Rehearse (practice run)',
    run: (a) => {
      const on = typeof a?.on === 'boolean' ? a.on : !rehearsal.value.on;
      if (on) start();
      else stop();
    },
  });
  app.commands.register({
    name: 'rehearseSummaryClose',
    label: 'Close summary',
    run: () => (rehearsalSummary.value = null),
  });
  // Recording is disabled while rehearsing (button, F9, Ctrl+R, voice, phone all use this command).
  const record = app.commands.get('record');
  if (record)
    app.commands.register({
      ...record,
      run: (args) => {
        if (rehearsal.value.on) {
          app.toast('🎭 Practice run: recording is off. End the rehearsal to record.', 'info');
          return;
        }
        record.run(args);
      },
    });
  app.escapeHandlers.unshift(() => {
    if (!rehearsalSummary.value) return false;
    rehearsalSummary.value = null;
    return true;
  });
}

/** 83 s → "1:23". */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
