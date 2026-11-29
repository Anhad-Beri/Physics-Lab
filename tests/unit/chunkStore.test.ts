import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { ChunkStore, lowSpace } from '../../src/recording/chunkStore';

let n = 0;
const fresh = () => new ChunkStore(`test-rec-${n++}`);
const bytes = (...v: number[]) => new Uint8Array(v);
const read = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];

describe('chunk store (spec 06 §4)', () => {
  it('flushed parts survive a "crash" and rebuild into the same bytes', async () => {
    const name = `test-rec-crash`;
    const a = new ChunkStore(name);
    await a.begin({ id: 'r1', startedAt: 1, mime: 'video/mp4', preset: '720p' });
    a.addPart(bytes(1, 2, 3), 0);
    a.addPart(bytes(4, 5), 3);
    await a.flush(2000);
    a.addPart(bytes(6), 5);
    await a.flush(4100);
    a.addPart(bytes(9, 9), 6); // never flushed: lost in the crash
    // New session (fresh instance, same DB).
    const b = new ChunkStore(name);
    const m = await b.findUnfinished();
    expect(m).toMatchObject({ id: 'r1', durationMs: 4100, done: false, bytes: 6 });
    const blob = (await b.rebuild('r1'))!;
    expect(await read(blob)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(blob.type).toBe('video/mp4');
    await b.adopt('r1', blob, m!.durationMs);
    expect(await b.findUnfinished()).toBeNull();
    expect((await b.getTake('r1'))?.durationMs).toBe(4100);
  });

  it('positions are honoured (out-of-order writes)', async () => {
    const s = fresh();
    await s.begin({ id: 'r', startedAt: 1, mime: 'video/mp4', preset: '720p' });
    s.addPart(bytes(0, 0, 0, 0), 0);
    s.addPart(bytes(7, 7), 1);
    await s.flush();
    expect(await read((await s.rebuild('r'))!)).toEqual([0, 7, 7, 0]);
  });

  it('finish stores the take and is not offered for recovery; discard removes everything', async () => {
    const s = fresh();
    await s.begin({ id: 'ok', startedAt: 1, mime: 'video/mp4', preset: '720p' });
    s.addPart(bytes(1), 0);
    await s.finish(new Blob([bytes(1)]), 1000);
    expect(await s.findUnfinished()).toBeNull();
    expect((await s.getTake('ok'))?.durationMs).toBe(1000);
    await s.begin({ id: 'bad', startedAt: 2, mime: 'video/mp4', preset: '720p' });
    s.addPart(bytes(1), 0);
    await s.flush();
    expect((await s.findUnfinished())?.id).toBe('bad');
    await s.discard('bad');
    expect(await s.findUnfinished()).toBeNull();
    expect(await s.rebuild('bad')).toBeNull();
  });

  it('encoded chunks are kept with timestamps and key flags', async () => {
    const s = fresh();
    await s.begin({ id: 'c', startedAt: 1, mime: 'video/mp4', preset: '720p' });
    const chunk = (ts: number, key: boolean) => ({
      timestamp: ts,
      duration: 33333,
      type: key ? 'key' : 'delta',
      byteLength: 2,
      copyTo: (d: Uint8Array) => d.set([ts % 255, 1]),
    });
    s.addChunk('video', chunk(0, true));
    s.addChunk('video', chunk(33333, false));
    s.addChunk('audio', chunk(0, true));
    await s.flush();
    const c = await s.getChunks('c');
    expect(c.map((x) => [x.kind, x.timestamp, x.key])).toEqual([
      ['video', 0, true],
      ['video', 33333, false],
      ['audio', 0, true],
    ]);
  });

  it('low-space levels', () => {
    expect(lowSpace({ quota: 10e9, usage: 0 })).toBe('ok');
    expect(lowSpace({ quota: 900 * 1024 ** 2, usage: 0 })).toBe('low');
    expect(lowSpace({ quota: 100 * 1024 ** 2, usage: 0 })).toBe('critical');
    expect(lowSpace(null)).toBe('ok');
  });
});
