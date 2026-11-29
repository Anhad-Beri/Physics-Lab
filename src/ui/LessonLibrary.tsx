import { useEffect, useRef } from 'preact/hooks';
import type { App } from '../app/App';
import { lesson, libraryList, libraryOpen, saveState } from '../app/lessonSetup';
import { downloadBlob } from './ReviewDialog';
import { templatePickerOpen } from '../app/templatesSetup';
import { TemplatePicker } from './TemplatePicker';

/** "Saved ✓" indicator (HTML toolbar, never recorded). */
export function SaveBadge({ app }: { app: App }) {
  const s = saveState.value.state;
  const text =
    s === 'saved' ? 'Saved ✓' : s === 'saving' ? 'Saving…' : s === 'error' ? '⚠ Not saved' : '● Unsaved';
  return (
    <button
      type="button"
      class={`save-badge ${s}`}
      aria-live="polite"
      aria-label={`${text}. Save now (Ctrl+S)`}
      title={`${lesson.value?.title ?? 'Lesson'}: ${text} (Ctrl+S saves now)`}
      onClick={() => void app.lessons?.save()}
    >
      {text}
    </button>
  );
}

/** Download a lesson as a .livelab file. */
export async function exportLesson(app: App, id?: string): Promise<void> {
  const r = await app.lessons?.exportFile(id);
  if (!r) return;
  downloadBlob(r.blob, r.name);
  app.toast(`⬇ Saved ${r.name}`, 'info');
}

const when = (t: number) =>
  new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Lesson library dialog (spec 05 §4): open, duplicate, delete, new. */
export function LessonLibrary({ app }: { app: App }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (libraryOpen.value) ref.current?.querySelector<HTMLElement>('button')?.focus();
  }, [libraryOpen.value]);
  if (!libraryOpen.value) return null;
  const api = app.lessons;
  const close = () => {
    libraryOpen.value = false;
    templatePickerOpen.value = false;
  };
  const current = lesson.value?.id;
  return (
    <div class="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="dialog library" role="dialog" aria-modal="true" aria-label="Lesson library" ref={ref}>
        <header class="dialog-head">
          <h2>📚 Lessons</h2>
          <button type="button" onClick={close} aria-label="Close library">
            ✕
          </button>
        </header>
        {templatePickerOpen.value ? (
          <TemplatePicker app={app} />
        ) : (
          <>
            <p class="muted small">Saved on this device only.</p>
            <ul class="lesson-list">
              {libraryList.value.length === 0 && <li class="muted">No saved lessons yet.</li>}
              {libraryList.value.map((m) => (
                <li class={m.id === current ? 'current' : ''} aria-label={m.title}>
                  {m.thumb ? <img src={m.thumb} alt="" width={96} height={54} /> : <span class="thumb" />}
                  <div class="meta">
                    <strong>{m.title}</strong>
                    <span class="muted small">
                      {m.scenes} scene{m.scenes === 1 ? '' : 's'} · {when(m.updatedAt)}
                      {m.id === current ? ' · open' : ''}
                    </span>
                  </div>
                  <div class="row">
                    <button
                      type="button"
                      disabled={m.id === current}
                      onClick={async () => {
                        if (await api?.open(m.id)) close();
                      }}
                    >
                      Open
                    </button>
                    <button type="button" onClick={() => void api?.duplicate(m.id)}>
                      Duplicate
                    </button>
                    <button
                      type="button"
                      aria-label={`Export ${m.title}`}
                      onClick={() => void exportLesson(app, m.id)}
                    >
                      Export
                    </button>
                    <button
                      type="button"
                      class="danger"
                      onClick={() => {
                        if (confirm(`Delete "${m.title}"? This cannot be undone.`)) void api?.remove(m.id);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <footer class="row">
              <button
                type="button"
                onClick={() => {
                  close();
                  app.commands.run('rehearse', { on: true });
                }}
              >
                🎭 Rehearse
              </button>
              <label class="btn">
                📥 Import .livelab…
                <input
                  type="file"
                  accept=".livelab,application/x-livelab,application/json"
                  aria-label="Import lesson file"
                  hidden
                  onChange={async (e) => {
                    const input = e.target as HTMLInputElement;
                    const file = input.files?.[0];
                    input.value = '';
                    if (file && (await api?.importFile(file))) close();
                  }}
                />
              </label>
              <button
                type="button"
                class="primary"
                onClick={async () => {
                  await api?.newLesson();
                  close();
                }}
              >
                ＋ New lesson
              </button>
              <button type="button" onClick={() => (templatePickerOpen.value = true)}>
                📋 New from template
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
