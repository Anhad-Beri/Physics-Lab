import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupModes } from '../../src/app/modeSetup';
import { setupLessons, lesson, saveState, AUTOSAVE_MS } from '../../src/app/lessonSetup';
import { LessonStore } from '../../src/lessons/lessonStore';
import { parseLesson, parseScene } from '../../src/lessons/schema';

let n = 0;
const freshStore = () => new LessonStore(`lessons-test-${n++}`);

function makeApp(store: LessonStore) {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupModes(app);
  const api = setupLessons(app, { store });
  return { app, api };
}

const tick = (app: App) => {
  for (const h of app.hooks.frame) h({} as Parameters<typeof h>[0]);
};

afterEach(() => {
  vi.useRealTimers();
});

describe('LessonStore (IndexedDB)', () => {
  it('save / list (newest first) / load / duplicate / delete', async () => {
    const s = freshStore();
    const mk = (id: string, t: number) =>
      parseLesson({ id, title: id, scenes: [parseScene({ id: `${id}-s` })], createdAt: t, updatedAt: t });
    await s.save(mk('a', 1));
    await s.save(mk('b', 2));
    expect((await s.list()).map((m) => m.id)).toEqual(['b', 'a']);
    expect((await s.load('a'))?.title).toBe('a');
    const d = await s.duplicate('a', 'c', 3);
    expect(d?.title).toBe('a (copy)');
    await s.setMeta('lastLessonId', 'a');
    await s.remove('a');
    expect(await s.load('a')).toBeNull();
    expect(await s.getMeta('lastLessonId')).toBeUndefined();
    expect((await s.list()).map((m) => m.id)).toEqual(['c', 'b']);
  });
});

describe('lesson autosave + restore (spec 05 §4)', () => {
  it('a fresh start is an unsaved new lesson; save → Saved ✓; a new app restores it', async () => {
    const store = freshStore();
    const { app, api } = makeApp(store);
    await api.ready;
    expect(saveState.value.state).toBe('unsaved');
    app.lab.add('box', { x: 500, y: 600 }, {});
    await Promise.resolve();
    await api.save();
    expect(saveState.value.state).toBe('saved');
    const id = lesson.value!.id;

    const b = makeApp(store);
    await b.api.ready;
    expect(lesson.value!.id).toBe(id);
    expect(b.app.lab.things.map((t) => t.type)).toEqual(['box']);
    expect(saveState.value.state).toBe('saved');
  });

  it('edits mark the lesson unsaved; the 10 s autosave stores them', async () => {
    const store = freshStore();
    vi.useFakeTimers({ toFake: ['setInterval'] });
    const { app, api } = makeApp(store);
    await api.ready;
    await api.save();
    app.lab.add('ball', { x: 400, y: 300 }, {});
    await Promise.resolve(); // modeSetup captures the setup in a microtask
    tick(app);
    expect(saveState.value.state).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
    vi.useRealTimers();
    await vi.waitFor(() => expect(saveState.value.state).toBe('saved'));
    const saved = await store.load(lesson.value!.id);
    expect(saved!.scenes[0].things.map((t) => t.type)).toEqual(['ball']);
  });

  it('library: new lesson, open the previous one, duplicate, delete the open one', async () => {
    const store = freshStore();
    const { app, api } = makeApp(store);
    await api.ready;
    app.lab.add('box', { x: 500, y: 600 }, {});
    await Promise.resolve();
    await api.save();
    const first = lesson.value!.id;
    await api.newLesson();
    expect(app.lab.things).toHaveLength(0);
    expect(lesson.value!.id).not.toBe(first);
    expect((await store.list()).length).toBe(2);
    expect(await api.open(first)).toBe(true);
    expect(app.lab.things.map((t) => t.type)).toEqual(['box']);
    await api.duplicate(first);
    expect((await store.list()).length).toBe(3);
    await api.remove(first);
    expect((await store.list()).length).toBe(2);
    expect(saveState.value.state).toBe('unsaved');
    expect(app.lab.things).toHaveLength(1);
  });
});
