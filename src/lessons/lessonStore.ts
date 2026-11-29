import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { parseLesson, type LessonJSON } from './schema';

/** Library entry (enough for the Lesson library list without loading every lesson). */
export interface LessonMeta {
  id: string;
  title: string;
  scenes: number;
  updatedAt: number;
  createdAt: number;
  /** Small PNG data URL of the first scene (optional; filled by the sidebar in T069). */
  thumb?: string;
}

interface LessonDB extends DBSchema {
  lessons: { key: string; value: { id: string; lesson: LessonJSON; meta: LessonMeta } };
  /** Key/value: 'lastLessonId', 'lastSceneIndex'. */
  meta: { key: string; value: unknown };
  /** Images (boards, slides) by SHA-256 of their bytes; referenced as "asset:<hash>". */
  assets: { key: string; value: { hash: string; blob: Blob; createdAt: number } };
}

export const LESSON_DB = 'livelab-lessons';

export async function sha256(blob: Blob): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** IndexedDB lesson store (spec 05 §4). Private: nothing leaves the device. */
export class LessonStore {
  private dbp: Promise<IDBPDatabase<LessonDB>> | null = null;

  constructor(private name = LESSON_DB) {}

  private db(): Promise<IDBPDatabase<LessonDB>> {
    this.dbp ??= openDB<LessonDB>(this.name, 2, {
      upgrade(db, old) {
        if (old < 1) {
          db.createObjectStore('lessons', { keyPath: 'id' });
          db.createObjectStore('meta');
        }
        if (old < 2) db.createObjectStore('assets', { keyPath: 'hash' });
      },
    });
    return this.dbp;
  }

  async save(lesson: LessonJSON, thumb?: string): Promise<LessonMeta> {
    const db = await this.db();
    const prev = await db.get('lessons', lesson.id);
    const meta: LessonMeta = {
      id: lesson.id,
      title: lesson.title,
      scenes: lesson.scenes.length,
      updatedAt: lesson.updatedAt,
      createdAt: lesson.createdAt,
      ...((thumb ?? prev?.meta.thumb) ? { thumb: thumb ?? prev?.meta.thumb } : {}),
    };
    await db.put('lessons', { id: lesson.id, lesson, meta });
    return meta;
  }

  /** Validated (and migrated) lesson, or null when missing or unreadable. */
  async load(id: string): Promise<LessonJSON | null> {
    const row = await (await this.db()).get('lessons', id);
    if (!row) return null;
    try {
      return parseLesson(row.lesson);
    } catch (e) {
      console.warn('[lessons] stored lesson failed validation', id, e);
      return null;
    }
  }

  /** Most recently updated first. */
  async list(): Promise<LessonMeta[]> {
    const rows = await (await this.db()).getAll('lessons');
    return rows.map((r) => r.meta).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async remove(id: string): Promise<void> {
    const db = await this.db();
    await db.delete('lessons', id);
    if ((await db.get('meta', 'lastLessonId')) === id) await db.delete('meta', 'lastLessonId');
  }

  /** Copy with a new id and " (copy)" title. */
  async duplicate(id: string, newId: string, now = Date.now()): Promise<LessonMeta | null> {
    const l = await this.load(id);
    if (!l) return null;
    return this.save({ ...l, id: newId, title: `${l.title} (copy)`, createdAt: now, updatedAt: now });
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    return (await (await this.db()).get('meta', key)) as T | undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await (await this.db()).put('meta', value, key);
  }

  /** Store an asset (deduplicated by content hash). Returns its hash. */
  async putAsset(blob: Blob): Promise<string> {
    const hash = await sha256(blob);
    const db = await this.db();
    if (!(await db.getKey('assets', hash))) await db.put('assets', { hash, blob, createdAt: Date.now() });
    return hash;
  }

  async getAsset(hash: string): Promise<Blob | undefined> {
    return (await (await this.db()).get('assets', hash))?.blob;
  }

  close(): void {
    void this.dbp?.then((d) => d.close());
    this.dbp = null;
  }
}
