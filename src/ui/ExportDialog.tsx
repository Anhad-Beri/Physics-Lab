import { useEffect, useState } from 'preact/hooks';
import type { App } from '../app/App';
import { BUNDLE_ITEMS, buildExport, exportOpen, singleName, zipBundle, zipName } from '../app/exportSetup';
import type { BundleItem } from '../recording/exportBundle';
import { downloadBlob, fmtBytes } from './ReviewDialog';

const MIME: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  png: 'image/png',
  livelab: 'application/x-livelab',
  srt: 'application/x-subrip',
  vtt: 'text/vtt',
  txt: 'text/plain',
};
const blobOf = (name: string, bytes: Uint8Array) =>
  new Blob([bytes as BlobPart], { type: MIME[name.split('.').pop() ?? ''] ?? 'application/octet-stream' });

/** Export dialog (spec 06 §8): pick items, download them one by one or as one ZIP. HTML only. */
export function ExportDialog({ app }: { app: App }) {
  const open = exportOpen.value;
  const [items, setItems] = useState<BundleItem[]>(BUNDLE_ITEMS.map((i) => i.id));
  const [busy, setBusy] = useState(false);
  const [sizes, setSizes] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (!exportOpen.value) return false;
      exportOpen.value = false;
      return true;
    });
  }, [app]);
  useEffect(() => {
    if (open) setSizes(null);
  }, [open]);
  if (!open) return null;

  const close = () => (exportOpen.value = false);
  const toggle = (id: BundleItem) =>
    setItems((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const run = async (zip: boolean) => {
    setBusy(true);
    try {
      const { files, base } = await buildExport(app, items);
      const names = Object.keys(files);
      setSizes(Object.fromEntries(names.map((n) => [n, files[n].length])));
      if (!names.length) {
        app.toast('Nothing to export: pick at least one item', 'warn');
        return;
      }
      if (zip) {
        const name = zipName(base);
        downloadBlob(new Blob([zipBundle(files) as BlobPart], { type: 'application/zip' }), name);
        app.toast(`⬇ Saved ${name}`, 'success');
      } else {
        for (const n of names) downloadBlob(blobOf(n, files[n]), singleName(n, base));
        app.toast(`⬇ Saved ${names.length} file${names.length === 1 ? '' : 's'}`, 'success');
      }
    } catch (e) {
      app.toast(`Export failed: ${(e as Error).message}`, 'warn');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="dialog-backdrop">
      <div class="dialog export" role="dialog" aria-modal="true" aria-label="Export take">
        <header class="dialog-head">
          <h2>📦 Export</h2>
          <button type="button" onClick={close} aria-label="Close export">
            ✕
          </button>
        </header>
        <p class="muted small">
          Everything is saved to this computer; nothing is uploaded. Upload the video yourself wherever you
          share lessons.
        </p>
        <fieldset class="export-items">
          <legend>Include</legend>
          {BUNDLE_ITEMS.map((i) => (
            <label class="row" key={i.id}>
              <input type="checkbox" checked={items.includes(i.id)} onChange={() => toggle(i.id)} />
              {i.label}
            </label>
          ))}
        </fieldset>
        {sizes && (
          <ul class="muted small" data-testid="export-files">
            {Object.entries(sizes).map(([n, s]) => (
              <li key={n}>
                {n} · {fmtBytes(s)}
              </li>
            ))}
          </ul>
        )}
        <footer class="dialog-foot">
          <span class="spacer" />
          <button type="button" onClick={close}>
            Close
          </button>
          <button type="button" disabled={busy || !items.length} onClick={() => void run(false)}>
            ⬇ Separate files
          </button>
          <button
            type="button"
            class="primary"
            disabled={busy || !items.length}
            onClick={() => void run(true)}
          >
            {busy ? 'Preparing…' : '📦 Download ZIP'}
          </button>
        </footer>
      </div>
    </div>
  );
}
