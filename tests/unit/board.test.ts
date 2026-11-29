import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupHistory } from '../../src/app/historySetup';
import { setupModes } from '../../src/app/modeSetup';
import { setupLessons } from '../../src/app/lessonSetup';
import { setupScenes } from '../../src/app/scenesSetup';
import { setupBoards, board, fitRect } from '../../src/app/boardSetup';
import { LessonStore } from '../../src/lessons/lessonStore';
import { serializeScene } from '../../src/lessons/sceneIO';
import { isImage, isPdf } from '../../src/lessons/importMedia';

describe('boards (spec 05 §6)', () => {
  it('fitRect contain letterboxes, cover crops', () => {
    expect(fitRect(800, 800, 1600, 900, 'contain')).toEqual({ x: 350, y: 0, w: 900, h: 900 });
    expect(fitRect(800, 800, 1600, 900, 'cover')).toEqual({ x: 0, y: -350, w: 1600, h: 1600 });
  });

  it('file type detection', () => {
    expect(isPdf(new File([''], 'a.PDF'))).toBe(true);
    expect(isImage(new File([''], 'x', { type: 'image/png' }))).toBe(true);
    expect(isImage(new File([''], 'notes.txt'))).toBe(false);
  });

  it('a board is saved with the scene, styled and removed (undoable)', async () => {
    const app = new App({ bus: new EventBus(), manual: true });
    registerCoreCommands(app);
    setupHistory(app);
    setupModes(app);
    const api = setupLessons(app, { store: new LessonStore('board-test') });
    setupScenes(app);
    setupBoards(app);
    await api.ready;
    const hash = await api.store.putAsset(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }));
    app.boards!.set({ image: `asset:${hash}`, fit: 'contain', dim: 0.25, mode: 'board' });
    expect(serializeScene(app).board?.image).toBe(`asset:${hash}`);
    expect(app.initial!.board?.dim).toBe(0.25);
    await Promise.resolve(); // separate undo entries (same-task changes coalesce)
    app.commands.run('boardStyle', { fit: 'cover', dim: 2 });
    expect(board.value).toMatchObject({ fit: 'cover', dim: 0.8 });
    await Promise.resolve();
    app.commands.run('boardClear');
    expect(serializeScene(app).board).toBeUndefined();
    app.commands.run('undo');
    expect(serializeScene(app).board?.fit).toBe('cover');
  });
});
