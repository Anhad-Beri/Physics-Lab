import { signal } from '@preact/signals';
import { buildChapters, type Chapter } from '../recording/chapters';
import { EventLog, type TakeEvent } from '../recording/eventLog';
import { kineticEnergy } from '../teaching/energyBars';
import { sceneCards } from './cardSetup';
import { lesson } from './lessonSetup';
import type { App } from './App';

/** The finished take's event log and chapters (review, export bundle, thumbnails). */
export const takeLog = signal<{ events: TakeEvent[]; durationMs: number; chapters: Chapter[] } | null>(null);

/**
 * Event log (spec 06 §5): while recording, scene changes, steps, releases, predict cards, replays and
 * layout changes are logged at recording time (paused time excluded). Stopping builds the chapters.
 */
export function setupEventLog(app: App): EventLog {
  const log = new EventLog(() => app.recorder?.elapsedMs ?? 0);
  const live = () => app.recorder?.state === 'recording' || app.recorder?.state === 'paused';

  app.bus.on('record:state', ({ state, prev }) => {
    if (state === 'recording' && (prev === 'countdown' || prev === 'idle')) {
      log.clear();
      takeLog.value = null;
      log.push('start', { title: app.scene?.title ?? '', id: app.scene?.id ?? '' }, 0);
    }
    if (state === 'review' && (prev === 'finalizing' || prev === 'recording')) {
      const durationMs = app.recorder?.result?.durationMs ?? app.recorder?.elapsedMs ?? 0;
      const events = log.toJSON();
      takeLog.value = { events, durationMs, chapters: buildChapters(events, durationMs) };
    }
  });
  app.bus.on('scene:change', ({ index, id }) => {
    if (live())
      log.push('scene', { id, title: lesson.value?.scenes[index]?.title ?? app.scene?.title ?? '' });
  });
  app.bus.on('step:advance', ({ index, label }) => {
    if (live()) log.push('step', { index, label: label ?? '' });
  });
  app.bus.on('release', ({ ids }) => {
    if (live() && ids.length) log.push('release', { ids });
  });
  app.bus.on('launcher:fire', ({ id }) => {
    if (live()) log.push('release', { ids: [id], fire: true });
  });
  app.bus.on('card:show', ({ id }) => {
    if (live()) log.push('card', { id, question: sceneCards.value.find((c) => c.id === id)?.question ?? '' });
  });
  app.bus.on('card:reveal', ({ id }) => {
    if (live()) log.push('reveal', { id });
  });
  app.bus.on('replay:start', () => {
    if (live()) log.push('replay');
  });
  app.bus.on('layout:change', ({ layout }) => {
    if (live()) log.push('layout', { layout });
  });
  // Kinetic energy samples (thumbnail: the most energetic moment).
  let n = 0;
  app.hooks.postStep.push(() => {
    if (!live() || app.recorder?.state !== 'recording' || ++n % 30 !== 0) return;
    let E = 0;
    for (const t of app.lab.things) if (!t.hidden) for (const b of t.bodies) E += kineticEnergy(b);
    if (Number.isFinite(E)) log.push('ke', { E: Math.round(E * 1000) / 1000 });
  });
  return log;
}
