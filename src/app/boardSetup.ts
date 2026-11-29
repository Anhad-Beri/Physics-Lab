import { signal } from '@preact/signals';
import { STAGE_H, STAGE_W } from '../core/units';
import type { SceneJSON } from '../lessons/schema';
import type { Layer } from '../render/renderer';
import { filesToImages } from '../lessons/importMedia';
import type { App } from './App';
import { sceneIndex } from './lessonSetup';

export type Board = NonNullable<SceneJSON['board']>;
export type ImportMode = 'pages' | 'current' | 'side';

/** The current scene's board (mirrors app.scene.board). */
export const board = signal<Board | null>(null);
export const importOpen = signal(false);
export const importBusy = signal<{ done: number; total: number } | null>(null);

const hashOf = (ref: string) => (ref.startsWith('asset:') ? ref.slice(6) : null);

/** Fit `iw×ih` into `w×h` (contain letterboxes, cover crops). */
export function fitRect(iw: number, ih: number, w: number, h: number, fit: Board['fit']) {
  const s = fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  const dw = iw * s;
  const dh = ih * s;
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
}

/** In the Side layout the slide gets its own panel (compositor); elsewhere it takes the stage's left 40%. */
export const SIDE_W = Math.round(STAGE_W * 0.4);

/**
 * Boards and slides (spec 05 §6): an image asset drawn as the stage background (recorded), with
 * contain/cover fit and a dim overlay; or a side slide beside the physics.
 */
export function setupBoards(app: App): void {
  const images = new Map<string, HTMLImageElement | 'loading' | 'error'>();
  const image = (ref: string): HTMLImageElement | null => {
    const h = hashOf(ref);
    const key = h ?? ref;
    const cur = images.get(key);
    if (cur instanceof HTMLImageElement) return cur;
    if (cur || typeof Image === 'undefined') return null;
    images.set(key, 'loading');
    void (async () => {
      const blob = h ? await app.lessons?.store.getAsset(h) : null;
      const src = blob ? URL.createObjectURL(blob) : h ? null : ref;
      if (!src) return void images.set(key, 'error');
      const img = new Image();
      img.onload = () => images.set(key, img);
      img.onerror = () => images.set(key, 'error');
      img.src = src;
    })();
    return null;
  };

  const write = (b: Board | null) => {
    const patch = (s: SceneJSON): SceneJSON => {
      const { board: _old, ...rest } = s;
      return b ? { ...rest, board: b } : (rest as SceneJSON);
    };
    if (app.scene) app.scene = patch(app.scene);
    if (app.initial) app.initial = patch(app.initial);
    board.value = b;
  };
  app.boards = {
    set: (b) => {
      app.beforeMutate?.(b ? 'set board' : 'remove board');
      write(b);
    },
    importFiles: (files, mode, opts) => importFiles(app, files, mode, opts),
    ready: (ref) => !!image(ref),
    image: (ref) => image(ref),
    sideSlide: () => {
      const b = board.value;
      return b && b.mode === 'side' ? image(b.image) : null;
    },
  };
  app.bus.on('scene:load', () => {
    board.value = app.scene?.board ?? null;
    if (board.value) image(board.value.image);
  });
  app.commands.register({
    name: 'importSlides',
    label: 'Import PDF / images',
    run: () => (importOpen.value = true),
  });
  app.commands.register({ name: 'boardClear', label: 'Remove board', run: () => app.boards!.set(null) });
  app.commands.register({
    name: 'boardStyle',
    label: 'Board fit / dim',
    run: (a) => {
      const b = board.value;
      if (!b) return;
      app.beforeMutate?.('board style', 'board-style');
      write({
        ...b,
        ...(a?.fit === 'contain' || a?.fit === 'cover' ? { fit: a.fit } : {}),
        ...(typeof a?.dim === 'number' ? { dim: Math.max(0, Math.min(0.8, a.dim)) } : {}),
      });
    },
  });
  app.escapeHandlers.unshift(() => {
    if (!importOpen.value || importBusy.value) return false;
    importOpen.value = false;
    return true;
  });

  const layer: Layer = {
    name: 'board',
    order: 12,
    enabled: () => !!board.value,
    draw(g, f) {
      const b = board.value!;
      const img = image(b.image);
      if (!img) return;
      g.save();
      if (b.mode === 'side') {
        const r = fitRect(img.naturalWidth, img.naturalHeight, SIDE_W - 24, STAGE_H - 24, 'contain');
        g.fillStyle = f.rc.theme.panel;
        g.fillRect(0, 0, SIDE_W, STAGE_H);
        g.drawImage(img, 12 + r.x, 12 + r.y, r.w, r.h);
      } else {
        const r = fitRect(img.naturalWidth, img.naturalHeight, STAGE_W, STAGE_H, b.fit);
        g.beginPath();
        g.rect(0, 0, STAGE_W, STAGE_H);
        g.clip();
        g.drawImage(img, r.x, r.y, r.w, r.h);
        if (b.dim > 0) {
          g.fillStyle = `rgba(0,0,0,${b.dim})`;
          g.fillRect(0, 0, STAGE_W, STAGE_H);
        }
      }
      g.restore();
    },
  };
  app.addLayer(layer);
}

/**
 * Import pages: 'pages' = one new scene per page with the page as its board; 'current' = the first
 * page becomes this scene's board; 'side' = one scene per page as a side slide.
 */
async function importFiles(
  app: App,
  files: File[],
  mode: ImportMode,
  opts: { fit?: Board['fit']; dim?: number } = {},
): Promise<number> {
  const store = app.lessons?.store;
  if (!store) return 0;
  importBusy.value = { done: 0, total: 0 };
  try {
    const pages = await filesToImages(files, (done, total) => (importBusy.value = { done, total }));
    if (!pages.length) {
      app.toast('No PDF pages or images found', 'warn');
      return 0;
    }
    const make = async (blob: Blob): Promise<Board> => ({
      image: `asset:${await store.putAsset(blob)}`,
      fit: opts.fit ?? 'contain',
      dim: opts.dim ?? 0.25,
      mode: mode === 'side' ? 'side' : 'board',
    });
    if (mode === 'current') {
      app.boards!.set(await make(pages[0]));
      app.toast('🖼 Board set for this scene', 'success');
      return 1;
    }
    for (let i = 0; i < pages.length; i++) {
      const b = await make(pages[i]);
      app.scenes?.add('blank');
      app.boards!.set(b);
      app.scenes?.rename(sceneIndex.value, `Page ${i + 1}`);
    }
    app.toast(`📄 Added ${pages.length} scene${pages.length > 1 ? 's' : ''}`, 'success');
    return pages.length;
  } catch (e) {
    console.warn('[import] failed', e);
    app.toast(`Import failed: ${(e as Error).message}`, 'warn');
    return 0;
  } finally {
    importBusy.value = null;
  }
}
