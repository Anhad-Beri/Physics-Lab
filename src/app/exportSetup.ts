import { signal } from '@preact/signals';
import { store } from '../core/store';
import { studentLink } from '../live/share';
import {
  bundleBase,
  bundleFiles,
  singleName,
  zipBundle,
  type BundleInput,
  type BundleItem,
} from '../recording/exportBundle';
import { takeCaptions } from './captionsSetup';
import { takeLog } from './eventLogSetup';
import { defaultThumbTitle, takeCandidates, thumbChoice, thumbnailPng } from './thumbnailSetup';
import type { App } from './App';

export const exportOpen = signal(false);

export const BUNDLE_ITEMS: { id: BundleItem; label: string }[] = [
  { id: 'video', label: 'Video (lesson.mp4)' },
  { id: 'srt', label: 'Captions (.srt)' },
  { id: 'vtt', label: 'Captions (.vtt)' },
  { id: 'chapters', label: 'Chapters (YouTube description)' },
  { id: 'thumbnail', label: 'Thumbnail (PNG)' },
  { id: 'livelab', label: 'Lesson file (.livelab)' },
  { id: 'link', label: 'Student link' },
];

const bytesOf = async (b: Blob | null | undefined) => (b ? new Uint8Array(await b.arrayBuffer()) : null);

/** Gather the take and its companions (only what was asked for is built). */
export async function gatherBundle(app: App, items: readonly BundleItem[]): Promise<BundleInput> {
  const res = app.recorder?.result;
  const title = app.lessons?.snapshot().title || store.lessonTitle.value || defaultThumbTitle(app);
  const want = (i: BundleItem) => items.includes(i);
  const input: BundleInput = { title, date: new Date() };
  if (want('video') && res?.blob) input.video = { bytes: (await bytesOf(res.blob))!, mime: res.mime };
  if (want('srt') || want('vtt')) input.cues = takeCaptions.value;
  if (want('chapters')) input.chapters = takeLog.value?.chapters;
  if (want('thumbnail') && res?.blob) {
    const choice = thumbChoice.value;
    const t = choice?.t ?? takeCandidates(app)[0]?.t ?? 0;
    input.thumbnail = await bytesOf(
      await thumbnailPng(app, t, choice?.title ?? defaultThumbTitle(app)).catch(() => null),
    );
  }
  if (want('livelab') || want('link')) {
    const l = app.lessons?.snapshot();
    if (l && want('livelab')) input.livelab = await bytesOf((await app.lessons!.exportFile())?.blob);
    if (l && want('link')) input.link = studentLink(l, location.href);
  }
  return input;
}

export interface ExportResult {
  files: Record<string, Uint8Array>;
  base: string;
}

export async function buildExport(app: App, items: readonly BundleItem[]): Promise<ExportResult> {
  const input = await gatherBundle(app, items);
  return { files: bundleFiles(input, items), base: bundleBase(input.title, input.date) };
}

export const zipName = (base: string) => `${base}.zip`;
export { singleName, zipBundle };

export function setupExport(app: App): void {
  app.bus.on('record:state', ({ state }) => {
    if (state !== 'review') exportOpen.value = false;
  });
  app.commands.register({
    name: 'exportBundle',
    label: 'Export the take (video, captions, chapters, thumbnail, lesson, link)',
    run: () => {
      if (app.recorder?.state === 'review' && app.recorder.result?.blob) exportOpen.value = true;
      else app.toast('Record a take first, then export it from the review screen', 'info');
    },
  });
}
