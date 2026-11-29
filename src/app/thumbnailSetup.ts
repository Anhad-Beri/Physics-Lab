import { signal } from '@preact/signals';
import { store } from '../core/store';
import { drawThumbnail, thumbnailTimes, thumbSize, type ThumbCandidate } from '../recording/thumbnail';
import { takeLog } from './eventLogSetup';
import type { App } from './App';

export const thumbOpen = signal(false);
/** The teacher's chosen frame and title for this take (export bundle reuses them). */
export const thumbChoice = signal<{ t: number; title: string } | null>(null);

/** Seek a video element and resolve once the frame is there (or after a timeout). */
function seek(v: HTMLVideoElement, ms: number): Promise<void> {
  return new Promise((res) => {
    const done = () => {
      v.removeEventListener('seeked', done);
      res();
    };
    v.addEventListener('seeked', done);
    v.currentTime = Math.max(0, ms / 1000);
    setTimeout(done, 2000);
  });
}

function loadVideo(blob: Blob): Promise<{ v: HTMLVideoElement; done: () => void }> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true;
  v.preload = 'auto';
  v.playsInline = true;
  v.src = url;
  const done = () => {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  };
  return new Promise((res, rej) => {
    v.addEventListener('loadeddata', () => res({ v, done }), { once: true });
    v.addEventListener('error', () => rej(new Error('video could not be decoded')), { once: true });
    setTimeout(() => rej(new Error('video load timed out')), 10_000);
  });
}

export const defaultThumbTitle = (app: App) =>
  app.scene?.title || store.lessonTitle.value || 'LiveLab lesson';

/** Candidate frames of the take under review. */
export function takeCandidates(app: App): ThumbCandidate[] {
  const d = app.recorder?.result?.durationMs ?? 0;
  return thumbnailTimes(takeLog.value?.events ?? [], d);
}

/** Small previews (data URLs) of the candidate frames, with the title drawn. */
export async function candidatePreviews(app: App, title: string): Promise<{ t: number; url: string }[]> {
  const blob = app.recorder?.result?.blob;
  if (!blob) return [];
  const { v, done } = await loadVideo(blob);
  try {
    const vertical = v.videoHeight > v.videoWidth;
    const { w, h } = thumbSize(vertical);
    const c = document.createElement('canvas');
    c.width = Math.round(w / 4);
    c.height = Math.round(h / 4);
    const g = c.getContext('2d')!;
    const theme = app.renderCtx().theme;
    const out: { t: number; url: string }[] = [];
    for (const cand of takeCandidates(app)) {
      await seek(v, cand.t);
      drawThumbnail(g, v, c.width, c.height, title, theme);
      out.push({ t: cand.t, url: c.toDataURL('image/jpeg', 0.75) });
    }
    return out;
  } finally {
    done();
  }
}

/** The full-size PNG for frame time t (1280×720, or 1080×1920 for vertical takes). */
export async function thumbnailPng(app: App, t: number, title: string): Promise<Blob | null> {
  const blob = app.recorder?.result?.blob;
  if (!blob) return null;
  const { v, done } = await loadVideo(blob);
  try {
    await seek(v, t);
    const { w, h } = thumbSize(v.videoHeight > v.videoWidth);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    drawThumbnail(c.getContext('2d')!, v, w, h, title, app.renderCtx().theme);
    return await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  } finally {
    done();
  }
}

export function setupThumbnail(app: App): void {
  app.bus.on('record:state', ({ state, prev }) => {
    if (state === 'recording' && prev !== 'paused') thumbChoice.value = null;
    if (state !== 'review') thumbOpen.value = false;
  });
  app.commands.register({
    name: 'thumbnail',
    label: 'Make a thumbnail',
    run: () => {
      if (app.recorder?.state === 'review' && app.recorder.result?.blob) thumbOpen.value = true;
    },
  });
}
