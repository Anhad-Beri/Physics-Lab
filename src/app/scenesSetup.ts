import { signal } from '@preact/signals';
import { uid } from '../core/ids';
import { store } from '../core/store';
import { parseScene, type LessonJSON, type SceneJSON } from '../lessons/schema';
import { renderThumbnail } from '../lessons/thumbnail';
import type { App } from './App';
import { lesson, sceneIndex } from './lessonSetup';
import { experimentRegistry } from './menuSetup';

/** Lesson sidebar open (HTML, left, collapsible). */
export const lessonSidebarOpen = signal(false);
/** Thumbnails by scene id (data URLs). */
export const thumbs = signal<Record<string, string>>({});

export type NewSceneKind = 'blank' | 'duplicate' | 'template';

export interface SceneOps {
  goto(i: number): void;
  add(kind: NewSceneKind, templateId?: string): void;
  move(from: number, to: number): void;
  rename(i: number, title: string): void;
  renameLesson(title: string): void;
  remove(i: number): void;
  /** Undo the last structural change (add/move/rename/delete); false when there is none. */
  undo(): boolean;
}

const THUMB_DEBOUNCE_MS = 600;

/**
 * Scene list operations for the lesson sidebar (spec 05 §1). Structural changes have their own undo
 * stack (scene undo is per scene and clears on scene change): Z falls back to it when the scene has
 * nothing to undo.
 */
export function setupScenes(app: App): SceneOps {
  const undoStack: { label: string; lesson: LessonJSON; index: number }[] = [];
  const thumbCache = new Map<string, string>();

  const current = (): LessonJSON => app.lessons!.snapshot();
  const thumbOf = (s: SceneJSON) => {
    const key = JSON.stringify([s.things, s.strokes, s.caption]);
    let url = thumbCache.get(key);
    if (url === undefined) {
      url = renderThumbnail(s, app.renderCtx());
      thumbCache.set(key, url);
      if (thumbCache.size > 200) thumbCache.delete(thumbCache.keys().next().value!);
    }
    return url;
  };
  const refreshThumbs = () => {
    if (!lesson.value) return;
    thumbs.value = Object.fromEntries(current().scenes.map((s) => [s.id, thumbOf(s)]));
  };
  const setTitle = (t: string) => {
    if (app.scene) app.scene = { ...app.scene, title: t };
    if (app.initial) app.initial = { ...app.initial, title: t };
  };

  /** Put `l` on stage at scene `i` (the outgoing scene is already folded into `l`). */
  const show = (l: LessonJSON, i: number) => {
    const idx = Math.max(0, Math.min(i, l.scenes.length - 1));
    app.transition?.capture();
    lesson.value = { ...l, scenes: [...l.scenes] };
    sceneIndex.value = idx;
    app.lessons!.showScene(l.scenes[idx]);
    app.bus.emit('scene:change', { index: idx, id: l.scenes[idx].id });
    refreshThumbs();
  };
  const remember = (label: string, l: LessonJSON) => {
    undoStack.push({ label, lesson: l, index: sceneIndex.value });
    if (undoStack.length > 50) undoStack.shift();
    store.canUndo.value = true;
  };
  /** Change the list only (the stage keeps its scene). */
  const relist = (label: string, before: LessonJSON, next: LessonJSON, index: number) => {
    remember(label, before);
    lesson.value = next;
    sceneIndex.value = index;
    refreshThumbs();
  };

  const ops: SceneOps = {
    goto(i) {
      const l = current();
      if (!Number.isInteger(i) || i < 0 || i >= l.scenes.length || i === sceneIndex.value) return;
      show(l, i);
    },
    add(kind, templateId) {
      const l = current();
      const cur = l.scenes[sceneIndex.value];
      const scene: SceneJSON =
        kind === 'duplicate'
          ? { ...structuredClone(cur), id: uid('scene'), title: `${cur.title} (copy)` }
          : parseScene({ id: uid('scene'), title: `Scene ${l.scenes.length + 1}` });
      const scenes = [...l.scenes];
      scenes.splice(sceneIndex.value + 1, 0, scene);
      remember('add scene', l);
      show({ ...l, scenes }, sceneIndex.value + 1);
      if (kind === 'template' && templateId) {
        const ex = experimentRegistry.find((e) => e.id === templateId);
        if (ex) {
          ex.run(app);
          setTitle(ex.label);
        }
      }
    },
    move(from, to) {
      const l = current();
      const n = l.scenes.length;
      if (from === to || from < 0 || to < 0 || from >= n || to >= n) return;
      const scenes = [...l.scenes];
      const [s] = scenes.splice(from, 1);
      scenes.splice(to, 0, s);
      const curId = l.scenes[sceneIndex.value].id;
      relist(
        'reorder scenes',
        l,
        { ...l, scenes },
        scenes.findIndex((x) => x.id === curId),
      );
    },
    rename(i, title) {
      const l = current();
      const t = title.trim();
      if (!t || !l.scenes[i] || l.scenes[i].title === t) return;
      const scenes = l.scenes.map((s, j) => (j === i ? { ...s, title: t } : s));
      relist('rename scene', l, { ...l, scenes }, sceneIndex.value);
      if (i === sceneIndex.value) setTitle(t);
    },
    renameLesson(title) {
      const l = current();
      const t = title.trim();
      if (!t || t === l.title) return;
      relist('rename lesson', l, { ...l, title: t }, sceneIndex.value);
    },
    remove(i) {
      const l = current();
      if (l.scenes.length <= 1 || !l.scenes[i]) {
        app.toast('A lesson keeps at least one scene', 'warn');
        return;
      }
      const title = l.scenes[i].title;
      const scenes = l.scenes.filter((_, j) => j !== i);
      const cur = sceneIndex.value;
      if (i === cur) {
        remember('delete scene', l);
        show({ ...l, scenes }, Math.min(i, scenes.length - 1));
      } else relist('delete scene', l, { ...l, scenes }, cur > i ? cur - 1 : cur);
      app.toast(`🗑 Deleted "${title}" (Z to undo)`);
    },
    undo() {
      const e = undoStack.pop();
      if (!e) return false;
      const onStage = lesson.value?.scenes[sceneIndex.value]?.id;
      if (e.lesson.scenes[e.index]?.id === onStage) {
        lesson.value = e.lesson;
        sceneIndex.value = e.index;
        setTitle(e.lesson.scenes[e.index].title);
        refreshThumbs();
      } else show(e.lesson, e.index);
      store.canUndo.value = undoStack.length > 0 || !!app.history?.canUndo;
      app.toast(`↶ Undid ${e.label}`);
      return true;
    },
  };

  // Z: scene history first, then structural changes.
  const undo = app.commands.get('undo');
  if (undo)
    app.commands.register({
      ...undo,
      run: (args) => {
        if (!app.history?.canUndo && ops.undo()) return;
        undo.run(args);
      },
    });
  app.commands.register({
    name: 'lessonSidebar',
    label: 'Lesson scenes',
    run: (args) => {
      lessonSidebarOpen.value = typeof args?.open === 'boolean' ? args.open : !lessonSidebarOpen.value;
      if (lessonSidebarOpen.value) refreshThumbs();
    },
  });
  app.commands.register({
    name: 'sceneAdd',
    label: 'New scene',
    run: (a) => ops.add((a?.kind as NewSceneKind) ?? 'blank', a?.template as string | undefined),
  });
  app.commands.register({ name: 'sceneGoto', label: 'Go to scene', run: (a) => ops.goto(Number(a?.index)) });
  app.commands.register({
    name: 'sceneMove',
    label: 'Move scene',
    run: (a) => ops.move(Number(a?.from), Number(a?.to)),
  });
  app.commands.register({
    name: 'sceneDelete',
    label: 'Delete scene',
    run: (a) => ops.remove(a?.index === undefined ? sceneIndex.value : Number(a.index)),
  });

  // The current scene's thumbnail follows changes (debounced); scene loads refresh all.
  let lastInitial: unknown = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  app.hooks.frame.push(() => {
    if (!lessonSidebarOpen.value || app.initial === lastInitial) return;
    lastInitial = app.initial;
    if (timer) clearTimeout(timer);
    timer = setTimeout(refreshThumbs, THUMB_DEBOUNCE_MS);
  });
  app.bus.on('scene:load', () => {
    if (lessonSidebarOpen.value) queueMicrotask(refreshThumbs);
  });
  // Navigation (→/←, PageDown/PageUp, clicker, peace gesture, phone remote all run next/prev).
  // Steps (T071) get first refusal through app.stepNav.
  const step = (dir: 1 | -1) => {
    if (app.stepNav?.(dir)) return;
    const n = lesson.value?.scenes.length ?? 1;
    const to = sceneIndex.value + dir;
    if (to < 0 || to >= n) {
      app.toast(dir > 0 ? 'Last scene' : 'First scene');
      return;
    }
    ops.goto(to);
    app.toast(`${to + 1} / ${n} · ${lesson.value!.scenes[to].title}`);
  };
  app.commands.register({ name: 'next', label: 'Next step / scene', keys: ['→'], run: () => step(1) });
  app.commands.register({ name: 'prev', label: 'Previous step / scene', keys: ['←'], run: () => step(-1) });
  app.scenes = ops;
  return ops;
}
