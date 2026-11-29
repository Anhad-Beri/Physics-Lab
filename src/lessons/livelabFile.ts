import { parseLesson, type LessonJSON } from './schema';

/** `.livelab` file (spec 05 §4): LessonJSON + embedded assets as data URLs, gzip when available. */
export const LIVELAB_FORMAT = 'livelab';
export const LIVELAB_MIME = 'application/x-livelab';
export const LIVELAB_EXT = '.livelab';

/** Asset references inside lesson JSON look like "asset:<sha256 hex>". */
export const ASSET_REF = /asset:([0-9a-f]{64})/g;

export interface LivelabFile {
  format: typeof LIVELAB_FORMAT;
  version: 1;
  lesson: LessonJSON;
  /** hash → data URL */
  assets: Record<string, string>;
}

/** Asset hashes a lesson refers to. */
export function assetRefs(lesson: LessonJSON): string[] {
  const s = JSON.stringify(lesson);
  return [...new Set([...s.matchAll(ASSET_REF)].map((m) => m[1]))];
}

export async function blobToDataUrl(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${b.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

export function dataUrlToBlob(url: string): Blob {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (!m) throw new Error('Bad data URL');
  const raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
}

const canGzip = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function pipe(
  data: Uint8Array<ArrayBuffer>,
  stream: GenericTransformStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Blob([data])
    .stream()
    .pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Pack a lesson (+ its assets) into a `.livelab` blob. */
export async function packLesson(
  lesson: LessonJSON,
  getAsset: (hash: string) => Promise<Blob | undefined>,
  opts: { gzip?: boolean } = {},
): Promise<Blob> {
  const assets: Record<string, string> = {};
  for (const h of assetRefs(lesson)) {
    const b = await getAsset(h);
    if (b) assets[h] = await blobToDataUrl(b);
  }
  const file: LivelabFile = { format: LIVELAB_FORMAT, version: 1, lesson, assets };
  const json = new TextEncoder().encode(JSON.stringify(file));
  const gz = (opts.gzip ?? true) && canGzip();
  const bytes = gz ? await pipe(json, new CompressionStream('gzip')) : json;
  return new Blob([bytes], { type: LIVELAB_MIME });
}

/** Read a `.livelab` blob (gzip or plain JSON). Throws with a readable message on bad input. */
export async function unpackLesson(
  blob: Blob,
): Promise<{ lesson: LessonJSON; assets: Record<string, Blob> }> {
  let bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (!canGzip()) throw new Error('This browser cannot open compressed .livelab files');
    bytes = await pipe(bytes, new DecompressionStream('gzip'));
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('Not a LiveLab lesson file');
  }
  const f = raw as Partial<LivelabFile> & Record<string, unknown>;
  // A bare LessonJSON is accepted too (hand-written / older exports).
  const lessonRaw = f.format === LIVELAB_FORMAT ? f.lesson : f;
  const lesson = parseLesson(lessonRaw);
  const assets: Record<string, Blob> = {};
  for (const [h, url] of Object.entries(f.assets ?? {}))
    if (/^[0-9a-f]{64}$/.test(h)) assets[h] = dataUrlToBlob(url);
  return { lesson, assets };
}

/** "My lesson" → "my-lesson.livelab". */
export function livelabFileName(title: string): string {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'lesson';
  return `${base}${LIVELAB_EXT}`;
}
