import { zipSync, strToU8, type Zippable } from 'fflate';
import { toSrt, toVtt, type Cue } from './captions';
import { chaptersToYouTube, type Chapter } from './chapters';

/**
 * Export bundle (spec 06 §8): the take and everything that goes with it, as single files or one ZIP.
 * Inner names are fixed (lesson.mp4, captions.srt …); the ZIP and single downloads use
 * "<lesson-title-slug>-<yyyy-mm-dd>".
 */
export type BundleItem = 'video' | 'srt' | 'vtt' | 'chapters' | 'thumbnail' | 'livelab' | 'link';

export interface BundleInput {
  title: string;
  date: Date;
  video?: { bytes: Uint8Array; mime: string };
  cues?: readonly Cue[] | null;
  chapters?: readonly Chapter[] | null;
  thumbnail?: Uint8Array | null;
  livelab?: Uint8Array | null;
  link?: { url: string; tooLong: boolean } | null;
}

export function slug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'lesson'
  );
}

export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const bundleBase = (title: string, date: Date) => `${slug(title)}-${isoDate(date)}`;

function linkText(link: NonNullable<BundleInput['link']>, title: string): string {
  return link.tooLong
    ? `"${title}" is too big for a link (it has images or many scenes).\nShare lesson.livelab instead: students open it at student.html → Open a lesson file.\n`
    : `Open "${title}" in LiveLab (student play mode):\n${link.url}\n`;
}

/** Files of the bundle (name inside the ZIP → bytes). Items with nothing to put in are left out. */
export function bundleFiles(input: BundleInput, items?: readonly BundleItem[]): Record<string, Uint8Array> {
  const want = (i: BundleItem) => !items || items.includes(i);
  const out: Record<string, Uint8Array> = {};
  if (want('video') && input.video)
    out[input.video.mime.includes('webm') ? 'lesson.webm' : 'lesson.mp4'] = input.video.bytes;
  if (want('srt') && input.cues?.length) out['captions.srt'] = strToU8(toSrt(input.cues));
  if (want('vtt') && input.cues?.length) out['captions.vtt'] = strToU8(toVtt(input.cues));
  if (want('chapters') && input.chapters?.length)
    out['chapters.txt'] = strToU8(chaptersToYouTube(input.chapters));
  if (want('thumbnail') && input.thumbnail) out['thumbnail.png'] = input.thumbnail;
  if (want('livelab') && input.livelab) out['lesson.livelab'] = input.livelab;
  if (want('link') && input.link) out['student-link.txt'] = strToU8(linkText(input.link, input.title));
  return out;
}

/** ZIP them: media is already compressed, so it is stored; text is deflated. */
export function zipBundle(files: Record<string, Uint8Array>): Uint8Array {
  const z: Zippable = {};
  for (const [name, data] of Object.entries(files))
    z[name] = [data, { level: /\.(mp4|webm|png|livelab)$/.test(name) ? 0 : 6 }];
  return zipSync(z);
}

/** Single-file download name: lesson.mp4 → "<slug>-<date>.mp4", captions.srt → "<slug>-<date>.srt". */
export function singleName(inner: string, base: string): string {
  if (inner === 'chapters.txt') return `${base}-chapters.txt`;
  if (inner === 'student-link.txt') return `${base}-student-link.txt`;
  if (inner === 'thumbnail.png') return `${base}-thumbnail.png`;
  return `${base}${inner.slice(inner.indexOf('.'))}`;
}
