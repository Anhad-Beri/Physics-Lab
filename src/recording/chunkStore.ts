import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface RecordingMeta {
  id: string;
  startedAt: number;
  updatedAt: number;
  mime: string;
  preset: string;
  /** Recorded time so far (pauses excluded). */
  durationMs: number;
  /** Finished normally (final blob saved in `takes`). */
  done: boolean;
  bytes: number;
  /** Decoder configs from the encoders (trim re-muxes the stored chunks with them). */
  tracks?: { video?: TrackConfig; audio?: TrackConfig };
}

export interface TrackConfig {
  codec: string;
  description?: Uint8Array;
  codedWidth?: number;
  codedHeight?: number;
  sampleRate?: number;
  numberOfChannels?: number;
}

type DecoderConfigLike = {
  codec: string;
  description?: AllowSharedBufferSource;
  codedWidth?: number;
  codedHeight?: number;
  sampleRate?: number;
  numberOfChannels?: number;
};

function copyBytes(b: AllowSharedBufferSource | undefined): Uint8Array | undefined {
  if (!b) return undefined;
  if (ArrayBuffer.isView(b)) return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  return new Uint8Array((b as ArrayBuffer).slice(0));
}

export interface StoredPart {
  id: string;
  seq: number;
  pos: number;
  data: Uint8Array;
}

export interface StoredChunk {
  id: string;
  seq: number;
  kind: 'video' | 'audio';
  timestamp: number;
  duration: number;
  key: boolean;
  data: Uint8Array;
}

export interface StoredTake {
  id: string;
  blob: Blob;
  mime: string;
  durationMs: number;
  createdAt: number;
}

interface RecDB extends DBSchema {
  recordings: { key: string; value: RecordingMeta };
  parts: { key: [string, number]; value: StoredPart; indexes: { byId: string } };
  chunks: { key: [string, number]; value: StoredChunk; indexes: { byId: string } };
  takes: { key: string; value: StoredTake };
}

export const REC_DB = 'livelab-recordings';

/**
 * Crash-safe recording storage (spec 06 §4). Muxer output and encoded chunks are buffered in memory
 * and flushed to IndexedDB every ~2 s under a recording id; an unfinished recording can be rebuilt on
 * the next start.
 */
export class ChunkStore {
  private db: Promise<IDBPDatabase<RecDB>> | null = null;
  private pendingParts: StoredPart[] = [];
  private pendingChunks: StoredChunk[] = [];
  private seq = 0;
  private chunkSeq = 0;
  private flushing: Promise<void> | null = null;
  meta: RecordingMeta | null = null;
  /** Id of the last finished or recovered take (review: re-record discards it). */
  lastId: string | null = null;

  constructor(private name = REC_DB) {}

  private open(): Promise<IDBPDatabase<RecDB>> {
    this.db ??= openDB<RecDB>(this.name, 1, {
      upgrade(db) {
        db.createObjectStore('recordings', { keyPath: 'id' });
        db.createObjectStore('parts', { keyPath: ['id', 'seq'] }).createIndex('byId', 'id');
        db.createObjectStore('chunks', { keyPath: ['id', 'seq'] }).createIndex('byId', 'id');
        db.createObjectStore('takes', { keyPath: 'id' });
      },
    });
    return this.db;
  }

  async begin(meta: Omit<RecordingMeta, 'updatedAt' | 'done' | 'bytes' | 'durationMs'>): Promise<void> {
    this.meta = { ...meta, updatedAt: Date.now(), done: false, bytes: 0, durationMs: 0 };
    this.seq = 0;
    this.chunkSeq = 0;
    this.pendingParts = [];
    this.pendingChunks = [];
    const db = await this.open();
    await db.put('recordings', this.meta);
  }

  /** Muxer write (copied by the caller). */
  addPart(data: Uint8Array, pos: number): void {
    if (!this.meta) return;
    this.pendingParts.push({ id: this.meta.id, seq: this.seq++, pos, data });
    this.meta.bytes = Math.max(this.meta.bytes, pos + data.length);
  }

  addChunk(
    kind: 'video' | 'audio',
    c: {
      timestamp: number;
      duration: number | null;
      type: string;
      byteLength: number;
      copyTo(d: Uint8Array): void;
    },
    meta?: { decoderConfig?: DecoderConfigLike },
  ): void {
    if (!this.meta) return;
    const dc = meta?.decoderConfig;
    if (dc) {
      this.meta.tracks = {
        ...this.meta.tracks,
        [kind]: {
          codec: dc.codec,
          description: copyBytes(dc.description),
          codedWidth: dc.codedWidth,
          codedHeight: dc.codedHeight,
          sampleRate: dc.sampleRate,
          numberOfChannels: dc.numberOfChannels,
        },
      };
    }
    const data = new Uint8Array(c.byteLength);
    c.copyTo(data);
    this.pendingChunks.push({
      id: this.meta.id,
      seq: this.chunkSeq++,
      kind,
      timestamp: c.timestamp,
      duration: c.duration ?? 0,
      key: c.type === 'key',
      data,
    });
  }

  /** Write everything buffered (call every ~2 s and at the end). */
  flush(durationMs?: number): Promise<void> {
    const run = async () => {
      if (!this.meta) return;
      if (durationMs !== undefined) this.meta.durationMs = durationMs;
      this.meta.updatedAt = Date.now();
      const parts = this.pendingParts.splice(0);
      const chunks = this.pendingChunks.splice(0);
      const db = await this.open();
      const tx = db.transaction(['recordings', 'parts', 'chunks'], 'readwrite');
      for (const p of parts) void tx.objectStore('parts').put(p);
      for (const c of chunks) void tx.objectStore('chunks').put(c);
      void tx.objectStore('recordings').put({ ...this.meta });
      await tx.done;
    };
    // Serialise flushes.
    const prev = this.flushing ?? Promise.resolve();
    const next = prev.then(run, run);
    this.flushing = next.finally(() => {
      if (this.flushing === next) this.flushing = null;
    });
    return next;
  }

  /** Normal end: save the final blob as a take, drop the parts (keep chunks for trimming). */
  async finish(blob: Blob | null, durationMs: number): Promise<void> {
    if (!this.meta) return;
    const id = this.meta.id;
    await this.flush(durationMs);
    const db = await this.open();
    if (blob) await db.put('takes', { id, blob, mime: this.meta.mime, durationMs, createdAt: Date.now() });
    this.meta.done = true;
    await db.put('recordings', { ...this.meta });
    await this.deleteStore('parts', id);
    this.meta = null;
    this.lastId = id;
  }

  /** Throw a recording away entirely (discard / re-record). */
  async discard(id = this.meta?.id): Promise<void> {
    if (!id) return;
    if (this.meta?.id === id) {
      this.meta = null;
      this.pendingParts = [];
      this.pendingChunks = [];
    }
    await this.flushing;
    const db = await this.open();
    await this.deleteStore('parts', id);
    await this.deleteStore('chunks', id);
    await db.delete('takes', id);
    await db.delete('recordings', id);
  }

  private async deleteStore(store: 'parts' | 'chunks', id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(store, 'readwrite');
    let cur = await tx.store.index('byId').openCursor(IDBKeyRange.only(id));
    while (cur) {
      await cur.delete();
      cur = await cur.continue();
    }
    await tx.done;
  }

  /** The most recent recording that never finished (crash / reload mid-take). */
  async findUnfinished(): Promise<RecordingMeta | null> {
    const db = await this.open();
    const all = (await db.getAll('recordings')).filter((r) => !r.done && r.bytes > 0);
    all.sort((a, b) => b.updatedAt - a.updatedAt);
    return all[0] ?? null;
  }

  /** Rebuild the file from the stored muxer writes. */
  async rebuild(id: string): Promise<Blob | null> {
    const db = await this.open();
    const meta = await db.get('recordings', id);
    const parts = await db.getAllFromIndex('parts', 'byId', id);
    if (!meta || !parts.length) return null;
    parts.sort((a, b) => a.seq - b.seq);
    let end = 0;
    for (const p of parts) end = Math.max(end, p.pos + p.data.length);
    const buf = new Uint8Array(end);
    for (const p of parts) buf.set(p.data, p.pos);
    return new Blob([buf], { type: meta.mime });
  }

  /** Mark a recovered recording as handled (it becomes a normal take). */
  async adopt(id: string, blob: Blob, durationMs: number): Promise<void> {
    const db = await this.open();
    const meta = await db.get('recordings', id);
    if (!meta) return;
    await db.put('takes', { id, blob, mime: meta.mime, durationMs, createdAt: Date.now() });
    await db.put('recordings', { ...meta, done: true, durationMs });
    await this.deleteStore('parts', id);
    this.lastId = id;
  }

  async getChunks(id: string): Promise<StoredChunk[]> {
    const db = await this.open();
    const c = await db.getAllFromIndex('chunks', 'byId', id);
    return c.sort((a, b) => a.seq - b.seq);
  }

  async getMeta(id: string): Promise<RecordingMeta | undefined> {
    return (await this.open()).get('recordings', id);
  }

  async getTake(id: string): Promise<StoredTake | undefined> {
    return (await this.open()).get('takes', id);
  }
}

/** Free-space warning level for the recording (spec 06 §4: warn < 1 GB). */
export function lowSpace(est: { quota?: number; usage?: number } | null): 'ok' | 'low' | 'critical' {
  if (!est?.quota) return 'ok';
  const free = est.quota - (est.usage ?? 0);
  if (free < 200 * 1024 ** 2) return 'critical';
  if (free < 1024 ** 3) return 'low';
  return 'ok';
}
