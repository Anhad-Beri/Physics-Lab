import { useEffect, useState } from 'preact/hooks';
import type { App } from '../app/App';
import {
  candidatePreviews,
  defaultThumbTitle,
  thumbChoice,
  thumbnailPng,
  thumbOpen,
} from '../app/thumbnailSetup';
import { fmtTrimTime } from '../recording/trim';
import { downloadBlob } from './ReviewDialog';

/** Thumbnail maker (spec 06 §7): 4 candidate frames, a title, PNG download. HTML only. */
export function ThumbnailDialog({ app }: { app: App }) {
  const open = thumbOpen.value;
  const [title, setTitle] = useState('');
  const [cands, setCands] = useState<{ t: number; url: string }[]>([]);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (!thumbOpen.value) return false;
      thumbOpen.value = false;
      return true;
    });
  }, [app]);
  useEffect(() => {
    if (open) setTitle(thumbChoice.value?.title ?? defaultThumbTitle(app));
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let dead = false;
    const id = setTimeout(() => {
      void candidatePreviews(app, title)
        .then((c) => {
          if (dead) return;
          setCands(c);
          const prev = thumbChoice.value?.t;
          const i = prev === undefined ? 0 : c.findIndex((x) => x.t === prev);
          setSel(Math.max(0, i));
        })
        .catch(() => !dead && setCands([]));
    }, 250);
    return () => {
      dead = true;
      clearTimeout(id);
    };
  }, [open, title]);
  if (!open) return null;

  const close = () => (thumbOpen.value = false);
  const download = async () => {
    const c = cands[sel];
    if (!c) return;
    setBusy(true);
    thumbChoice.value = { t: c.t, title };
    const png = await thumbnailPng(app, c.t, title);
    setBusy(false);
    if (!png) {
      app.toast("Couldn't make the thumbnail", 'warn');
      return;
    }
    const slug = (title || 'thumbnail')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    downloadBlob(png, `${slug || 'thumbnail'}-thumbnail.png`);
  };
  return (
    <div class="dialog-backdrop">
      <div class="dialog thumbs" role="dialog" aria-modal="true" aria-label="Thumbnail">
        <header class="dialog-head">
          <h2>🖼 Thumbnail</h2>
          <button type="button" onClick={close} aria-label="Close thumbnail">
            ✕
          </button>
        </header>
        <label class="row">
          Title
          <input
            type="text"
            value={title}
            maxLength={80}
            aria-label="Thumbnail title"
            onInput={(e) => setTitle(e.currentTarget.value)}
          />
        </label>
        <div class="thumb-grid" role="radiogroup" aria-label="Thumbnail frame">
          {cands.length === 0 && <p class="muted">Finding good frames…</p>}
          {cands.map((c, i) => (
            <button
              type="button"
              role="radio"
              aria-checked={i === sel}
              aria-label={`Frame at ${fmtTrimTime(c.t)}`}
              class={`thumb-cand${i === sel ? ' on' : ''}`}
              onClick={() => setSel(i)}
            >
              <img src={c.url} alt="" />
              <span class="muted small">{fmtTrimTime(c.t)}</span>
            </button>
          ))}
        </div>
        <footer class="dialog-foot">
          <span class="spacer" />
          <button type="button" onClick={close}>
            Close
          </button>
          <button
            type="button"
            class="primary"
            disabled={busy || cands.length === 0}
            onClick={() => void download()}
          >
            {busy ? 'Making…' : '⬇ Download PNG'}
          </button>
        </footer>
      </div>
    </div>
  );
}
