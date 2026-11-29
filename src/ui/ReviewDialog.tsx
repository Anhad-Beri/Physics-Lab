import { useEffect, useMemo } from 'preact/hooks';
import { ChaptersPanel } from './ChaptersPanel';
import { takeRevision } from '../app/trimSetup';
import type { App } from '../app/App';
import { store } from '../core/store';
import { fmtElapsed } from './RecordingChrome';

export function fmtBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** "LiveLab - Projectile motion - 2026-11-28 14-05.mp4" (safe on every OS). */
export function takeFileName(title: string, mime: string, d = new Date()): string {
  const safe =
    title
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || 'Lesson';
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}`;
  const ext = mime.includes('webm') ? 'webm' : 'mp4';
  return `LiveLab - ${safe} - ${stamp}.${ext}`;
}

/** Trigger a browser download of a blob (no upload: private by default). */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Review dialog (spec 06 §1): player, duration, size, Download, Export bundle, Trim, Re-record, Back. */
export function ReviewDialog({ app }: { app: App }) {
  const st = store.recorder.value;
  void takeRevision.value; // re-read the take after a trim
  const res = st === 'review' ? app.recorder?.result : null;
  const url = useMemo(() => (res?.blob ? URL.createObjectURL(res.blob) : null), [res?.blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (store.recorder.value !== 'review') return false;
      app.recorder?.close();
      return true;
    });
  }, [app]);
  if (!res) return null;
  const webm = res.mime.includes('webm');
  const name = takeFileName(app.scene?.title ?? store.lessonTitle.value, res.mime);
  const back = () => app.recorder?.close();
  const download = () => {
    if (!res.blob) return;
    downloadBlob(res.blob, name);
    app.toast(`⬇ Saved ${name}`, 'info');
  };
  const rerecord = () => {
    if (!confirm('Discard this take and record again? The current video will be deleted.')) return;
    const id = app.chunkStore?.lastId;
    app.recorder?.discard();
    if (id) void app.chunkStore?.discard(id);
    app.commands.run('record');
  };
  const soon = (what: string) => app.toast(`${what} arrives in a later build`, 'info');
  return (
    <div class="dialog-backdrop">
      <div class="dialog review" role="dialog" aria-modal="true" aria-label="Review recording">
        <header class="dialog-head">
          <h2>Your recording</h2>
          <button type="button" onClick={back} aria-label="Close review">
            ✕
          </button>
        </header>
        {url ? (
          <video class="review-player" src={url} controls playsInline aria-label="Recorded video" />
        ) : (
          <p class="help-note">
            The video couldn't be saved{app.recorder?.error ? `: ${app.recorder.error}` : ''}.
          </p>
        )}
        <p class="review-meta">
          <span data-testid="review-duration">{fmtElapsed(res.durationMs)}</span> ·{' '}
          <span data-testid="review-size">{fmtBytes(res.size)}</span> ·{' '}
          {webm ? "WebM (your browser can't make MP4)" : 'MP4'}
        </p>
        <ChaptersPanel app={app} base={name.replace(/\.[a-z0-9]+$/i, '')} />
        <footer class="dialog-foot">
          <button type="button" class="primary" onClick={download} disabled={!res.blob}>
            ⬇ Download {webm ? 'WebM' : 'MP4'}
          </button>
          <button type="button" onClick={() => app.commands.run('exportBundle')} disabled={!res.blob}>
            📦 Export bundle
          </button>
          <button
            type="button"
            onClick={() => (app.commands.has('trim') ? app.commands.run('trim') : soon('Trim'))}
          >
            ✂ Trim
          </button>
          <button type="button" onClick={() => app.commands.run('thumbnail')} disabled={!res.blob}>
            🖼 Thumbnail
          </button>
          <button type="button" onClick={() => app.commands.run('aiQuiz')}>
            ✨ AI quiz
          </button>
          <span class="spacer" />
          <button type="button" onClick={rerecord}>
            ⟲ Re-record
          </button>
          <button type="button" onClick={back}>
            Back to lesson
          </button>
        </footer>
      </div>
    </div>
  );
}
