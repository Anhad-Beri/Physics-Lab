import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { App } from '../app/App';
import type { RecordingMeta } from '../recording/chunkStore';
import { fmtElapsed } from './RecordingChrome';

const pending = signal<RecordingMeta | null>(null);
const busy = signal(false);

/** On start: offer to recover an unfinished recording (spec 06 §4). HTML only. */
export function RecoveryDialog({ app }: { app: App }) {
  useEffect(() => {
    void app.chunkStore
      ?.findUnfinished()
      .then((m) => (pending.value = m))
      .catch((e) => console.warn('[recovery] check failed', e));
  }, [app]);
  const m = pending.value;
  if (!m) return null;

  const recover = async () => {
    busy.value = true;
    try {
      const blob = await app.chunkStore!.rebuild(m.id);
      if (!blob) throw new Error('nothing was saved');
      await app.chunkStore!.adopt(m.id, blob, m.durationMs);
      app.recorder?.recovered({ blob, mime: m.mime, durationMs: m.durationMs, size: blob.size });
      app.toast('🎬 Recording recovered', 'info');
    } catch (e) {
      app.toast(`Couldn't recover the recording: ${(e as Error).message}`, 'warn');
    } finally {
      busy.value = false;
      pending.value = null;
    }
  };
  const discard = async () => {
    if (!confirm('Delete the unfinished recording? This cannot be undone.')) return;
    await app.chunkStore?.discard(m.id);
    pending.value = null;
  };
  return (
    <div class="dialog-backdrop">
      <div class="dialog" role="alertdialog" aria-modal="true" aria-label="Recover recording">
        <header class="dialog-head">
          <h2>Recover your last recording ({fmtElapsed(m.durationMs)})?</h2>
        </header>
        <p>
          LiveLab closed while you were recording on {new Date(m.startedAt).toLocaleString()}. Everything up
          to the last couple of seconds was saved on this computer.
        </p>
        <footer class="dialog-foot">
          <span class="spacer" />
          <button type="button" onClick={discard} disabled={busy.value}>
            Discard
          </button>
          <button type="button" class="primary" onClick={recover} disabled={busy.value} autoFocus>
            {busy.value ? 'Recovering…' : 'Recover'}
          </button>
        </footer>
      </div>
    </div>
  );
}
