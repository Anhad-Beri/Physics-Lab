import { useEffect, useState } from 'preact/hooks';
import type { App } from '../app/App';
import { fmtDuration, rehearsal, rehearsalSummary } from '../app/rehearseSetup';

/** Toolbar "Practice run" timer + End (replaces Record while rehearsing). HTML only. */
export function PracticeRun({ app }: { app: App }) {
  const r = rehearsal.value;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!r.on) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [r.on]);
  if (!r.on) return null;
  return (
    <span class="practice-run" role="group" aria-label="Practice run">
      <span class="badge">🎭 Practice run</span>
      <span class="timer" aria-label="Rehearsal time">
        {fmtDuration(performance.now() - r.startedAt)}
      </span>
      <button type="button" class="btn" onClick={() => app.commands.run('rehearse', { on: false })}>
        ■ End
      </button>
    </span>
  );
}

/** End-of-rehearsal summary (HTML only, never recorded). */
export function RehearsalSummaryDialog({ app }: { app: App }) {
  const s = rehearsalSummary.value;
  if (!s) return null;
  const close = () => app.commands.run('rehearseSummaryClose');
  const unseen = Math.max(0, s.lessonScenes - s.scenes.length);
  return (
    <div class="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="dialog rehearsal-summary" role="dialog" aria-modal="true" aria-label="Rehearsal summary">
        <header class="dialog-head">
          <h2>🎭 Practice run</h2>
          <button type="button" onClick={close} aria-label="Close summary">
            ✕
          </button>
        </header>
        <dl class="summary-stats">
          <dt>Duration</dt>
          <dd data-testid="rehearsal-duration">{fmtDuration(s.durationMs)}</dd>
          <dt>Scenes visited</dt>
          <dd data-testid="rehearsal-scenes">
            {s.scenes.length} of {s.lessonScenes}
          </dd>
          <dt>Steps</dt>
          <dd data-testid="rehearsal-steps">{s.steps}</dd>
        </dl>
        <ol class="summary-scenes">
          {s.scenes.map((t, i) => (
            <li>
              {t} <span class="muted small">{fmtDuration(s.sceneMs[i])}</span>
            </li>
          ))}
        </ol>
        {unseen > 0 && (
          <p class="muted small">
            {unseen} scene{unseen > 1 ? 's' : ''} not visited.
          </p>
        )}
        <footer class="row">
          <button type="button" onClick={() => app.commands.run('rehearse', { on: true })}>
            ↻ Practice again
          </button>
          <button type="button" class="primary" onClick={close}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
