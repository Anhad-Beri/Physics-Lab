import { useState } from 'preact/hooks';
import type { App } from '../app/App';
import { board, importBusy, importOpen, type ImportMode } from '../app/boardSetup';

const MODES: { id: ImportMode; label: string; hint: string }[] = [
  {
    id: 'pages',
    label: 'One scene per page',
    hint: 'Each page becomes the board (background) of a new scene.',
  },
  { id: 'current', label: 'Board of this scene', hint: 'The first page becomes this scene’s background.' },
  { id: 'side', label: 'Side slides', hint: 'One scene per page; the slide sits beside the physics.' },
];

/** PDF / image import dialog (spec 05 §6). HTML only. */
export function ImportDialog({ app }: { app: App }) {
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<ImportMode>('pages');
  const [fit, setFit] = useState<'contain' | 'cover'>('contain');
  const [dim, setDim] = useState(0.25);
  if (!importOpen.value) return null;
  const busy = importBusy.value;
  const close = () => {
    if (!busy) importOpen.value = false;
  };
  return (
    <div class="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="dialog import-dialog" role="dialog" aria-modal="true" aria-label="Import slides">
        <header class="dialog-head">
          <h2>📄 Import PDF or images</h2>
          <button type="button" onClick={close} aria-label="Close import" disabled={!!busy}>
            ✕
          </button>
        </header>
        <p class="muted small">Pages are rendered on this device; nothing is uploaded.</p>
        <input
          type="file"
          multiple
          accept="application/pdf,.pdf,image/png,image/jpeg,image/svg+xml,image/webp"
          aria-label="PDF or image files"
          onChange={(e) => setFiles([...((e.target as HTMLInputElement).files ?? [])])}
        />
        <fieldset>
          <legend>Use the pages as</legend>
          {MODES.map((m) => (
            <label class="row">
              <input type="radio" name="import-mode" checked={mode === m.id} onChange={() => setMode(m.id)} />
              <span>
                {m.label} <span class="muted small">{m.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div class="row">
          <label>
            Fit{' '}
            <select
              aria-label="Board fit"
              value={fit}
              onChange={(e) => setFit((e.target as HTMLSelectElement).value as 'contain' | 'cover')}
            >
              <option value="contain">Contain</option>
              <option value="cover">Cover</option>
            </select>
          </label>
          <label>
            Dim{' '}
            <input
              type="range"
              aria-label="Board dim"
              min={0}
              max={0.8}
              step={0.05}
              value={dim}
              onInput={(e) => setDim(Number((e.target as HTMLInputElement).value))}
            />
          </label>
        </div>
        {busy && <p role="status">Rendering pages… {busy.total ? `${busy.done} / ${busy.total}` : ''}</p>}
        <footer class="row">
          {board.value && (
            <button type="button" onClick={() => app.commands.run('boardClear')} disabled={!!busy}>
              Remove this scene’s board
            </button>
          )}
          <button
            type="button"
            class="primary"
            disabled={!files.length || !!busy}
            onClick={async () => {
              const n = await app.boards!.importFiles(files, mode, { fit, dim });
              if (n) {
                importOpen.value = false;
                setFiles([]);
              }
            }}
          >
            Import
          </button>
        </footer>
      </div>
    </div>
  );
}
