import { useEffect } from 'preact/hooks';
import type { App } from '../app/App';
import { countdownN } from '../app/recorderSetup';
import { store } from '../core/store';

export function fmtElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Toolbar recording status: timer + pause/stop (HTML, never recorded). */
export function RecStatus({ app }: { app: App }) {
  const st = store.recorder.value;
  if (st !== 'recording' && st !== 'paused' && st !== 'finalizing') return null;
  return (
    <div class="rec-status" role="status" aria-label="Recording status">
      <span class={`rec-dot ${st}`} aria-hidden="true" />
      <span class="rec-time">{st === 'finalizing' ? 'Saving…' : fmtElapsed(store.recordElapsed.value)}</span>
      {st !== 'finalizing' && (
        <>
          <button
            type="button"
            onClick={() => app.commands.run('recordPause')}
            aria-label={st === 'paused' ? 'Resume recording' : 'Pause recording'}
          >
            {st === 'paused' ? '▶' : '⏸'}
          </button>
          <button type="button" onClick={() => app.commands.run('stop')} aria-label="Stop recording">
            ■
          </button>
        </>
      )}
    </div>
  );
}

/** Countdown overlay + red window border while recording (HTML only: never in the video). */
export function RecordingChrome() {
  const st = store.recorder.value;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('is-recording', st === 'recording');
    root.classList.toggle('is-rec-paused', st === 'paused');
  }, [st]);
  const n = countdownN.value;
  if (st !== 'countdown' || n <= 0) return null;
  return (
    <div class="countdown" role="timer" aria-live="assertive" aria-label={`Recording starts in ${n}`}>
      <span key={n}>{n}</span>
      <small>Esc to cancel</small>
    </div>
  );
}
