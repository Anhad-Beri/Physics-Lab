import type { App } from '../app/App';
import { stopwatch } from '../app/stopwatchSetup';

/** Stopwatch buttons (HTML, never recorded): shown with the on-stage display. */
export function StopwatchControls({ app }: { app: App }) {
  const s = stopwatch.value;
  if (!s.visible) return null;
  const run = (action: string) => app.commands.run('stopwatch', { action });
  return (
    <div class="panel stopwatch-controls" role="group" aria-label="Stopwatch">
      <button type="button" class="small primary" onClick={() => run(s.running ? 'stop' : 'start')}>
        {s.running ? '⏸ Stop' : '▶ Start'}
      </button>
      <button type="button" class="small" disabled={!s.running} onClick={() => run('lap')}>
        Lap
      </button>
      <button type="button" class="small" onClick={() => run('reset')}>
        Reset
      </button>
      <button
        type="button"
        class="small"
        aria-pressed={s.auto}
        title="Start on Release, stop on the first collision of the selected object"
        onClick={() => run('auto')}
      >
        Auto
      </button>
      <button type="button" class="icon" aria-label="Close stopwatch" onClick={() => run('hide')}>
        ✕
      </button>
    </div>
  );
}
