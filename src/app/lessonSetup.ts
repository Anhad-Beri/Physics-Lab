import { signal } from '@preact/signals';
import { uid } from '../core/ids';
import { LessonStore, type LessonMeta } from '../lessons/lessonStore';
import { parseLesson, parseScene, type LessonJSON, type SceneJSON } from '../lessons/schema';
import { loadScene, serializeScene } from '../lessons/sceneIO';
import { livelabFileName, packLesson, unpackLesson } from '../lessons/livelabFile';
import type { App } from './App';

/** Autosave interval (spec 05 §4). */
export const AUTOSAVE_MS = 10_000;

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';

/** The open lesson (its scenes as last saved; the current scene lives in the app). */
export const lesson = signal<LessonJSON | null>(null);
export const sceneIndex = signal(0);
export const saveState = signal<{ state: SaveState; at: number }>({ state: 'saved', at: 0 });
export const libraryOpen = signal(false);
export const libraryList = signal<LessonMeta[]>([]);

export interface LessonApi {
  store: LessonStore;
  /** Current lesson with the current scene folded in. */
  snapshot(): LessonJSON;
  save(): Promise<void>;
  showScene(scene: SceneJSON): void;
  open(id: string): Promise<boolean>;
  newLesson(): Promise<void>;
  duplicate(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  refreshList(): Promise<void>;
  /** Pack a lesson (default: the open one) as a .livelab blob. */
  exportFile(id?: string): Promise<{ blob: Blob; name: string } | null>;
  /** Import a .livelab file as a new lesson and open it. */
  importFile(file: Blob): Promise<boolean>;
  /** Start a new lesson as a copy of a template and open it. */
  newFromTemplate(template: LessonJSON): Promise<void>;
  /** Save a lesson as given and open it at its first scene (student links, imports). */
  adopt(l: LessonJSON): Promise<void>;
  /** Resolves once the last lesson has been restored (or a new one started). */
  ready: Promise<void>;
  isReady?: boolean;
}

function blankLesson(scene: SceneJSON): LessonJSON {
  const now = Date.now();
  return parseLesson({
    id: uid('lesson'),
    title: 'Untitled lesson',
    scenes: [scene],
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Lesson persistence (spec 05 §4): IndexedDB store, autosave every 10 s while there are unsaved
 * changes and on blur / tab hide / scene change, "Saved ✓" state, and the library actions.
 * What is saved for the current scene is its setup (`app.initial`): in Edit mode that follows every
 * change; Present-mode runtime changes are not saved.
 */
export function setupLessons(
  app: App,
  opts: { store?: LessonStore; restore?: boolean; welcome?: boolean } = {},
): LessonApi {
  const store = opts.store ?? new LessonStore();
  let lastSavedJson = '';
  let lastInitial: unknown = null;
  let lastLesson: unknown = null;
  let saving: Promise<void> | null = null;

  const currentScene = (): SceneJSON => {
    app.flushInitial?.();
    return app.initial ?? serializeScene(app);
  };
  const snapshot = (): LessonJSON => {
    const l = lesson.value ?? blankLesson(currentScene());
    const scenes = [...l.scenes];
    scenes[Math.min(sceneIndex.value, scenes.length - 1)] = currentScene();
    return { ...l, scenes };
  };
  const contentJson = (l: LessonJSON) => JSON.stringify({ ...l, updatedAt: 0 });

  const markIfChanged = () => {
    if (app.initial === lastInitial && lesson.value === lastLesson) return;
    lastInitial = app.initial;
    lastLesson = lesson.value;
    if (saveState.value.state === 'saved' && lastSavedJson && contentJson(snapshot()) !== lastSavedJson)
      saveState.value = { state: 'unsaved', at: saveState.value.at };
  };

  const save = async (): Promise<void> => {
    // Never save over the stored lesson before it has been restored.
    await ready;
    if (saving) await saving;
    const base = lesson.value;
    const l = snapshot();
    const json = contentJson(l);
    if (json === lastSavedJson && saveState.value.state === 'saved') return;
    const doc = { ...l, updatedAt: Date.now() };
    saveState.value = { state: 'saving', at: saveState.value.at };
    saving = (async () => {
      try {
        await store.save(doc);
        await store.setMeta('lastLessonId', doc.id);
        await store.setMeta('lastSceneIndex', sceneIndex.value);
        // Scene-list edits made while saving win (they are saved next time round).
        if (lesson.value === base) lesson.value = doc;
        lastSavedJson = json;
        lastInitial = app.initial;
        lastLesson = lesson.value;
        if (lesson.value !== doc && contentJson(snapshot()) !== json) {
          saveState.value = { state: 'unsaved', at: Date.now() };
          return;
        }
        saveState.value = { state: 'saved', at: Date.now() };
      } catch (e) {
        console.warn('[lessons] save failed', e);
        saveState.value = { state: 'error', at: saveState.value.at };
      }
    })();
    await saving;
    saving = null;
  };

  /** Put a lesson on stage; `stored` = it is already in the database as is. */
  const show = (l: LessonJSON, index: number, stored = true) => {
    const i = Math.max(0, Math.min(index, l.scenes.length - 1));
    lesson.value = l;
    sceneIndex.value = i;
    loadScene(app, l.scenes[i], { setInitial: true });
    app.history?.clear();
    lastInitial = app.initial;
    lastLesson = l;
    lastSavedJson = stored ? contentJson(snapshot()) : '';
    saveState.value = stored ? { state: 'saved', at: l.updatedAt } : { state: 'unsaved', at: 0 };
  };

  /** Load one scene of the open lesson onto the stage (scene navigation; the list is unchanged). */
  const showScene = (scene: SceneJSON) => {
    loadScene(app, scene, { setInitial: true });
    app.history?.clear();
  };

  const refreshList = async () => {
    libraryList.value = await store.list();
  };

  const open = async (id: string): Promise<boolean> => {
    if (lesson.value?.id !== id) await save();
    const l = await store.load(id);
    if (!l) {
      app.toast('That lesson could not be opened', 'warn');
      return false;
    }
    const idx = (await store.getMeta<number>('lastSceneIndex')) ?? 0;
    show(
      l,
      lesson.value?.id === id ? sceneIndex.value : id === (await store.getMeta('lastLessonId')) ? idx : 0,
    );
    await store.setMeta('lastLessonId', id);
    app.toast(`📖 ${l.title}`);
    return true;
  };

  const newLesson = async () => {
    await save();
    const l = blankLesson(parseScene({ id: uid('scene'), title: 'Scene 1' }));
    show(l, 0, false);
    await save();
    await refreshList();
  };

  const duplicate = async (id: string) => {
    if (id === lesson.value?.id) await save();
    await store.duplicate(id, uid('lesson'));
    await refreshList();
  };

  const remove = async (id: string) => {
    await store.remove(id);
    if (id === lesson.value?.id) {
      // The open lesson stays on screen as a fresh, unsaved lesson.
      lesson.value = blankLesson(currentScene());
      sceneIndex.value = 0;
      lastSavedJson = '';
      saveState.value = { state: 'unsaved', at: 0 };
    }
    await refreshList();
  };

  const exportFile = async (id?: string) => {
    let l: LessonJSON | null;
    if (!id || id === lesson.value?.id) {
      await save();
      l = snapshot();
    } else l = await store.load(id);
    if (!l) return null;
    const blob = await packLesson(l, (h) => store.getAsset(h));
    return { blob, name: livelabFileName(l.title) };
  };

  const importFile = async (file: Blob): Promise<boolean> => {
    let unpacked;
    try {
      unpacked = await unpackLesson(file);
    } catch (e) {
      app.toast(`Could not import: ${(e as Error).message}`, 'warn');
      return false;
    }
    for (const b of Object.values(unpacked.assets)) await store.putAsset(b);
    let l = unpacked.lesson;
    // Never overwrite a lesson already on this device.
    if (await store.load(l.id)) l = { ...l, id: uid('lesson') };
    await adopt(l);
    app.toast(`📥 Imported "${l.title}"`, 'success');
    return true;
  };

  /** Save a lesson as given and open it at its first scene. */
  const adopt = async (l: LessonJSON) => {
    await save();
    await store.save(l);
    await store.setMeta('lastSceneIndex', 0);
    show(l, 0);
    await store.setMeta('lastLessonId', l.id);
    await refreshList();
  };

  /** "New from template": a fresh copy of a template lesson (spec 05 §8). */
  const newFromTemplate = async (t: LessonJSON) => {
    const now = Date.now();
    const l = parseLesson({
      ...JSON.parse(JSON.stringify(t)),
      id: uid('lesson'),
      tags: t.tags.filter((x) => x !== 'template'),
      createdAt: now,
      updatedAt: now,
    });
    await adopt(l);
    app.toast(`📋 New lesson from "${t.title}"`, 'success');
  };

  app.commands.register({ name: 'save', label: 'Save lesson now', keys: ['Ctrl+S'], run: () => void save() });
  app.commands.register({
    name: 'library',
    label: 'Lesson library',
    run: () => {
      void refreshList();
      libraryOpen.value = !libraryOpen.value;
    },
  });
  app.escapeHandlers.unshift(() => {
    if (!libraryOpen.value) return false;
    libraryOpen.value = false;
    return true;
  });

  // Change tracking is cheap (identity of the captured setup); content is compared only when it moves.
  app.hooks.frame.push(markIfChanged);
  app.bus.on('scene:change', () => void save());
  const timer = setInterval(() => {
    markIfChanged();
    if (saveState.value.state === 'unsaved' || saveState.value.state === 'error') void save();
  }, AUTOSAVE_MS);
  if (typeof window !== 'undefined') {
    window.addEventListener('blur', () => void save());
    window.addEventListener('pagehide', () => void save());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void save();
    });
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
      }
    });
  }
  void timer;

  const ready = (async () => {
    try {
      const last = opts.restore === false ? undefined : await store.getMeta<string>('lastLessonId');
      const l = last ? await store.load(last) : null;
      if (l) {
        show(l, (await store.getMeta<number>('lastSceneIndex')) ?? 0);
        return;
      }
    } catch (e) {
      console.warn('[lessons] restore failed', e);
    }
    // Very first run: open the "Welcome to LiveLab" tour as the teacher's first lesson (T137).
    if (opts.welcome && !(await store.list()).length) {
      try {
        const { welcomeLesson } = await import('../lessons/templates/welcome');
        const now = Date.now();
        const w = welcomeLesson();
        const l = parseLesson({ ...w, id: uid('lesson'), tags: ['welcome'], createdAt: now, updatedAt: now });
        await store.save(l);
        await store.setMeta('lastLessonId', l.id);
        await store.setMeta('lastSceneIndex', 0);
        show(l, 0);
        return;
      } catch (e) {
        console.warn('[lessons] welcome lesson failed', e);
      }
    }
    // No saved lesson: the current stage becomes scene 1 of a new (not yet saved) lesson.
    const first = { ...currentScene(), title: 'Scene 1' };
    app.scene = app.scene ? { ...app.scene, title: first.title } : first;
    if (app.initial) app.initial = first;
    lesson.value = blankLesson(first);
    sceneIndex.value = 0;
    lastSavedJson = '';
    lastInitial = app.initial;
    saveState.value = { state: 'unsaved', at: 0 };
  })().finally(() => {
    api.isReady = true;
  });

  // Drag and drop a .livelab file anywhere on the app to import it.
  if (typeof window !== 'undefined') {
    const isFile = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    window.addEventListener('dragover', (e) => {
      if (isFile(e)) e.preventDefault();
    });
    window.addEventListener('drop', (e) => {
      const file = [...(e.dataTransfer?.files ?? [])].find((x) => /.livelab$|.json$/i.test(x.name));
      if (!file) return;
      e.preventDefault();
      void importFile(file);
    });
  }

  const api: LessonApi = {
    store,
    snapshot,
    save,
    showScene,
    open,
    newLesson,
    duplicate,
    remove,
    refreshList,
    exportFile,
    importFile,
    newFromTemplate,
    adopt,
    ready,
  };
  app.lessons = api;
  return api;
}
