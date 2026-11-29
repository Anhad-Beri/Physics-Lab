import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import {
  packLesson,
  unpackLesson,
  assetRefs,
  livelabFileName,
  blobToDataUrl,
  dataUrlToBlob,
} from '../../src/lessons/livelabFile';
import { LessonStore, sha256 } from '../../src/lessons/lessonStore';
import { parseLesson, parseScene } from '../../src/lessons/schema';

const png = new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])], { type: 'image/png' });

async function lessonWithAsset() {
  const hash = await sha256(png);
  const lesson = parseLesson({
    id: 'L1',
    title: 'Forces & Motion',
    scenes: [
      parseScene({ id: 's1', title: 'Ramp', notes: '**hi**', caption: { title: 'A', text: 'B' } }),
      parseScene({
        id: 's2',
        title: 'Board',
        things: [{ id: 'b', type: 'ball', name: 'Ball', x: 1, y: 2, data: { image: `asset:${hash}` } }],
      }),
    ],
    createdAt: 1,
    updatedAt: 2,
  });
  return { hash, lesson };
}

describe('.livelab files (spec 05 §4)', () => {
  it('round-trips (gzip and plain) with embedded assets', async () => {
    const { hash, lesson } = await lessonWithAsset();
    expect(assetRefs(lesson)).toEqual([hash]);
    for (const gzip of [true, false]) {
      const blob = await packLesson(lesson, async (h) => (h === hash ? png : undefined), { gzip });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      expect(bytes[0] === 0x1f && bytes[1] === 0x8b).toBe(gzip);
      const back = await unpackLesson(blob);
      expect(back.lesson).toEqual(lesson);
      expect(new Uint8Array(await back.assets[hash].arrayBuffer())).toEqual(
        new Uint8Array(await png.arrayBuffer()),
      );
      expect(back.assets[hash].type).toBe('image/png');
    }
  });

  it('rejects garbage with a readable error; accepts a bare LessonJSON', async () => {
    await expect(unpackLesson(new Blob(['not json']))).rejects.toThrow(/Not a LiveLab/);
    const { lesson } = await lessonWithAsset();
    const back = await unpackLesson(new Blob([JSON.stringify(lesson)]));
    expect(back.lesson.title).toBe('Forces & Motion');
  });

  it('data URLs, file names, asset store dedupe', async () => {
    const url = await blobToDataUrl(png);
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
    expect(new Uint8Array(await dataUrlToBlob(url).arrayBuffer())).toEqual(
      new Uint8Array(await png.arrayBuffer()),
    );
    expect(livelabFileName('Forces & Motion!')).toBe('forces-motion.livelab');
    expect(livelabFileName('???')).toBe('lesson.livelab');
    const s = new LessonStore('livelab-file-test');
    const h1 = await s.putAsset(png);
    const h2 = await s.putAsset(new Blob([await png.arrayBuffer()], { type: 'image/png' }));
    expect(h1).toBe(h2);
    expect((await s.getAsset(h1))?.size).toBe(png.size);
  });
});
