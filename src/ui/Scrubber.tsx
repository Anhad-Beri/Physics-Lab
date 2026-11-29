import type { App } from '../app/App';
import { replaying, scrub } from '../app/replaySetup';
import { store } from '../core/store';

/**
 * Replay scrubber (spec 04 §2): bottom of the stage while paused. Drag through the last 10 s, then
 * "Resume from here" (undoable) or go back to the live state. HTML: never recorded.
 */
export function Scrubber({ app }: { app: App }) {
  const buf = app.replay;
  const s = scrub.value;
  if (!store.paused.value || replaying.value || !buf || buf.size < 2) return null;
  const t0 = s?.t0 ?? buf.firstTime;
  const t1 = s?.t1 ?? buf.lastTime;
  const t = s?.t ?? t1;
  const back = t - t1;
  return (
    <div class="panel scrubber" role="group" aria-label="Replay scrubber">
      <span aria-hidden="true">⏪</span>
      <input
        type="range"
        aria-label="Replay time"
        aria-valuetext={`${back.toFixed(1)} s`}
        min={t0}
        max={t1}
        step={1 / 60}
        value={t}
        onInput={(e) => app.commands.run('scrubTo', { t: Number((e.target as HTMLInputElement).value) })}
      />
      <output class="readout">{back < -0.005 ? `${back.toFixed(2)} s` : 'now'}</output>
      {s && (
        <>
          <button type="button" class="small primary" onClick={() => app.commands.run('scrubResume')}>
            ▶ Resume from here
          </button>
          <button type="button" class="small" onClick={() => app.commands.run('scrubCancel')}>
            Back to live
          </button>
        </>
      )}
    </div>
  );
}
