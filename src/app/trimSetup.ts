import { signal } from '@preact/signals';
import { buildChapters } from '../recording/chapters';
import { shiftCues } from '../recording/captions';
import type { TrackConfig } from '../recording/chunkStore';
import {
  remux,
  selectionMs,
  selectTrim,
  shiftedChunks,
  type TrimChunk,
  type TrimSelection,
} from '../recording/trim';
import { takeCaptions } from './captionsSetup';
import { takeLog } from './eventLogSetup';
import type { App } from './App';

/** Trim dialog open (HTML, never recorded). */
export const trimOpen = signal(false);
/** Bumped whenever the take under review changes (the review dialog re-reads it). */
export const takeRevision = signal(0);

export interface TrimSource {
  chunks: TrimChunk[];
  tracks: { video?: TrackConfig; audio?: TrackConfig };
}

/**
 * Trim (spec 06 §6): the source is the take's stored encoded chunks (IndexedDB) plus the encoders'
 * decoder configs; after a trim, the trimmed chunks become the source so it can be trimmed again.
 */
export function setupTrim(app: App): TrimApi {
  let src: TrimSource | null = null;
  app.bus.on('record:state', ({ state, prev }) => {
    if (state === 'recording' && prev !== 'paused') src = null;
    if (state !== 'review') trimOpen.value = false;
  });

  const source = async (): Promise<TrimSource | null> => {
    if (src) return src;
    const st = app.chunkStore;
    const id = st?.lastId;
    if (!st || !id) return null;
    const [chunks, meta] = await Promise.all([st.getChunks(id), st.getMeta(id)]);
    if (!chunks.length || !meta?.tracks?.video) return null;
    src = { chunks, tracks: meta.tracks };
    return src;
  };

  const apply = async (inMs: number, outMs: number): Promise<TrimSelection | null> => {
    const s = await source();
    const rec = app.recorder;
    if (!s || !rec?.result) return null;
    const sel = selectTrim(s.chunks, inMs, outMs);
    if (!sel) return null;
    let bytes: Uint8Array;
    try {
      bytes = remux(sel, s.tracks);
    } catch (e) {
      app.toast(`Couldn't trim: ${(e as Error).message}`, 'warn');
      return null;
    }
    const durationMs = Math.round(selectionMs(sel));
    const blob = new Blob([bytes as BlobPart], { type: 'video/mp4' });
    rec.replaceResult({ blob, mime: 'video/mp4', durationMs, size: blob.size });
    src = { chunks: shiftedChunks(sel), tracks: s.tracks };
    // Chapters and captions follow the cut.
    const log = takeLog.value;
    if (log) {
      const events = log.events
        .map((e) => ({ ...e, t: e.t - sel.inMs }))
        .filter((e) => e.type !== 'start' && e.t >= 0 && e.t < durationMs);
      const startTitle = [...log.events]
        .reverse()
        .find((e) => e.t <= sel.inMs && (e.type === 'scene' || e.type === 'start'));
      events.unshift({ t: 0, type: 'start', data: { title: startTitle?.data.title ?? '' } });
      takeLog.value = { events, durationMs, chapters: buildChapters(events, durationMs) };
    }
    if (takeCaptions.value) takeCaptions.value = shiftCues(takeCaptions.value, -sel.inMs, durationMs);
    takeRevision.value++;
    app.toast(`✂ Trimmed to ${(durationMs / 1000).toFixed(1)} s`, 'success');
    return sel;
  };

  app.commands.register({
    name: 'trim',
    label: 'Trim recording',
    run: async () => {
      if (app.recorder?.state !== 'review') return;
      if (!(await source())) {
        app.toast('This take can’t be trimmed (no stored MP4 chunks: WebM fallback or private mode)', 'warn');
        return;
      }
      trimOpen.value = true;
    },
  });
  api = { source, apply };
  return api;
}

export interface TrimApi {
  source(): Promise<TrimSource | null>;
  apply(inMs: number, outMs: number): Promise<TrimSelection | null>;
}
let api: TrimApi | null = null;
/** The trim API for the dialog (null before setup). */
export const trimApi = (): TrimApi | null => api;
