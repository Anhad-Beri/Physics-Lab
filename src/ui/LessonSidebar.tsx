import { useState } from 'preact/hooks';
import type { App } from '../app/App';
import { lesson, sceneIndex } from '../app/lessonSetup';
import { experimentRegistry } from '../app/menuSetup';
import { lessonSidebarOpen, thumbs } from '../app/scenesSetup';
import { sceneSteps, stepEditor } from '../app/stepsSetup';
import { StepEditor } from './StepEditor';
import { rehearsal } from '../app/rehearseSetup';
import { sceneNotes } from '../app/notesSetup';

/** Inline-editable title (Enter / blur commits, Esc cancels). */
function EditableTitle(props: { value: string; label: string; onCommit(v: string): void; class?: string }) {
  const [editing, setEditing] = useState(false);
  if (!editing)
    return (
      <button
        type="button"
        class={`title-btn ${props.class ?? ''}`}
        title="Double-click to rename"
        aria-label={`${props.label}: ${props.value} (double-click to rename)`}
        onDblClick={() => setEditing(true)}
        onKeyDown={(e) => {
          if (e.key === 'F2') setEditing(true);
        }}
      >
        {props.value}
      </button>
    );
  return (
    <input
      type="text"
      class="title-input"
      aria-label={`Rename ${props.label.toLowerCase()}`}
      value={props.value}
      ref={(el) => el?.focus()}
      onKeyDown={(e) => {
        e.stopPropagation();
        const el = e.target as HTMLInputElement;
        if (e.key === 'Enter') {
          props.onCommit(el.value);
          setEditing(false);
        } else if (e.key === 'Escape') setEditing(false);
      }}
      onBlur={(e) => {
        props.onCommit((e.target as HTMLInputElement).value);
        setEditing(false);
      }}
    />
  );
}

/** Lesson sidebar (spec 05 §1): HTML, never recorded. */
export function LessonSidebar({ app }: { app: App }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const l = lesson.value;
  if (!lessonSidebarOpen.value || !l) return null;
  const ops = app.scenes!;
  const cur = sceneIndex.value;
  return (
    <aside class="lesson-sidebar panel" aria-label="Lesson scenes">
      <header>
        <EditableTitle
          value={l.title}
          label="Lesson title"
          class="lesson-title"
          onCommit={(v) => ops.renameLesson(v)}
        />
        <button
          type="button"
          class="icon"
          aria-label="Rehearse"
          title="Practice run: everything works, recording is off"
          aria-pressed={rehearsal.value.on}
          onClick={() => app.commands.run('rehearse')}
        >
          🎭
        </button>
        <button
          type="button"
          class="icon"
          aria-label="Close scenes"
          onClick={() => app.commands.run('lessonSidebar', { open: false })}
        >
          ✕
        </button>
      </header>
      <ol class="scene-list">
        {l.scenes.map((s, i) => (
          <li
            key={s.id}
            class={`${i === cur ? 'current' : ''} ${over === i && drag !== null && drag !== i ? 'drop' : ''}`}
            aria-label={`Scene ${i + 1}: ${s.title}`}
            aria-current={i === cur ? 'true' : undefined}
            draggable
            onDragStart={(e) => {
              setDrag(i);
              e.dataTransfer?.setData('text/plain', String(i));
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(i);
            }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              const from = drag ?? Number(e.dataTransfer?.getData('text/plain'));
              if (Number.isInteger(from)) ops.move(from, i);
              setDrag(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
          >
            <button
              type="button"
              class="thumb-btn"
              aria-label={`Go to scene ${i + 1}`}
              onClick={() => ops.goto(i)}
            >
              <span class="num">{i + 1}</span>
              {thumbs.value[s.id] ? (
                <img src={thumbs.value[s.id]} alt="" width={160} height={90} draggable={false} />
              ) : (
                <span class="thumb blank" />
              )}
            </button>
            <div class="scene-row">
              <EditableTitle value={s.title} label="Scene title" onCommit={(v) => ops.rename(i, v)} />
              <div class="scene-actions">
                <button
                  type="button"
                  class="icon"
                  aria-label={`Move scene ${i + 1} up`}
                  disabled={i === 0}
                  onClick={() => ops.move(i, i - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="icon"
                  aria-label={`Move scene ${i + 1} down`}
                  disabled={i === l.scenes.length - 1}
                  onClick={() => ops.move(i, i + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="icon danger"
                  aria-label={`Delete scene ${i + 1}`}
                  disabled={l.scenes.length <= 1}
                  onClick={() => ops.remove(i)}
                >
                  🗑
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <label class="scene-notes">
        <span class="small muted">📝 Notes (scene {cur + 1}, never recorded)</span>
        <textarea
          aria-label="Scene notes"
          rows={4}
          value={sceneNotes.value}
          placeholder="**Ask:** which lands first?"
          onKeyDown={(e) => e.stopPropagation()}
          onInput={(e) => app.commands.run('setNotes', { text: (e.target as HTMLTextAreaElement).value })}
        />
      </label>
      <StepEditor app={app} />
      {!stepEditor.value.open && (
        <button type="button" class="btn" onClick={() => app.commands.run('stepEditor', { open: true })}>
          🪜 Steps{sceneSteps.value.length ? ` (${sceneSteps.value.length})` : ''}
        </button>
      )}
      <footer class="scene-add">
        <button type="button" onClick={() => ops.add('blank')}>
          ＋ Blank
        </button>
        <button type="button" onClick={() => ops.add('duplicate')}>
          ⧉ Duplicate
        </button>
        <button type="button" onClick={() => app.commands.run('importSlides')}>
          📄 PDF / images
        </button>
        <select
          aria-label="New scene from template"
          value=""
          onChange={(e) => {
            const id = (e.target as HTMLSelectElement).value;
            if (id) ops.add('template', id);
            (e.target as HTMLSelectElement).value = '';
          }}
        >
          <option value="">＋ From template…</option>
          {experimentRegistry.map((x) => (
            <option value={x.id}>
              {x.icon} {x.label}
            </option>
          ))}
        </select>
      </footer>
    </aside>
  );
}
