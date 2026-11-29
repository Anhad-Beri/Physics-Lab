import { drawChalkStroke } from '../drawing/chalk';
import { drawStyle } from '../drawing/tools';
import { arrowFromStroke } from '../drawing/arrow';
import type { Layer } from '../render/renderer';
import type { App } from './App';

/** Eraser reach around its path (stage px). */
const ERASE_R = 14;

/**
 * Chalk annotations (spec 03 §3): the Chalk tool's strokes go into app.chalk (undoable, saved in
 * scenes), drawn by the recorded `strokes` layer; the Eraser rubs strokes out; Clear chalk empties it.
 */
export function setupChalk(app: App): void {
  app.strokeHandlers.set('chalk', (s) => {
    app.beforeMutate?.('chalk');
    app.chalk.add(
      {
        points: s.points,
        color: drawStyle.colour.value,
        width: drawStyle.width.value,
        kind: 'chalk',
        persist: drawStyle.chalkFade.value === 'stay',
      },
      app.now,
    );
  });
  app.strokeHandlers.set('arrow', (s) => {
    app.beforeMutate?.('arrow');
    app.chalk.add(
      {
        points: arrowFromStroke(s.points).points,
        color: drawStyle.colour.value,
        width: drawStyle.width.value,
        kind: 'arrow',
        persist: drawStyle.chalkFade.value === 'stay',
      },
      app.now,
    );
  });
  app.strokeHandlers.set('eraser', (s) => erase(app, s.raw));

  app.commands.register({
    name: 'clearChalk',
    label: 'Clear chalk',
    run: () => {
      if (!app.chalk.strokes.length) return;
      app.beforeMutate?.('clear chalk');
      app.chalk.clear();
      app.toast('Chalk cleared (Ctrl+Z to undo)', 'info');
    },
  });
  // "chalk red" (voice / command bar): pick the colour and the chalk tool.
  app.commands.register({
    name: 'chalk',
    label: 'Chalk',
    run: (args) => {
      if (typeof args?.color === 'string') drawStyle.colour.value = args.color;
      app.input?.setTool('chalk');
    },
  });

  const layer: Layer = {
    name: 'strokes',
    order: 80,
    enabled: () => app.chalk.strokes.length > 0,
    draw(g, f) {
      const now = app.now;
      app.chalk.expire(now);
      for (const s of app.chalk.strokes) drawChalkStroke(g, s, f.rc.theme, app.chalk.alpha(s, now));
    },
  };
  app.addLayer(layer);
}

/** Remove strokes the eraser path touched (one undo step). */
export function erase(app: App, path: readonly { x: number; y: number }[]): number {
  const ids = app.chalk.near(path, ERASE_R);
  if (!ids.length) return 0;
  app.beforeMutate?.('erase');
  return app.chalk.remove(ids);
}
