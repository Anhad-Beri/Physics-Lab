import type { App } from '../app/App';
import { sceneCards } from '../app/cardSetup';
import { sceneSteps, stepEditor, stepIndex } from '../app/stepsSetup';
import { store } from '../core/store';
import type { StepAction } from '../lessons/schema';
import { describeAction, type Step } from '../lessons/steps';

const MANUAL: { id: string; label: string }[] = [
  { id: 'release', label: 'Release all' },
  { id: 'wait', label: 'Wait 1 s' },
  { id: 'caption', label: 'Caption…' },
  { id: 'card', label: 'Show prediction card' },
  { id: 'hideSel', label: 'Hide the selection' },
];

/** Step editor (spec 05 §3): Edit-mode sidebar sub-panel, HTML only. */
export function StepEditor({ app }: { app: App }) {
  const ed = stepEditor.value;
  if (!ed.open) return null;
  void store.thingVersion.value;
  const api = app.steps!;
  const list = sceneSteps.value;
  const name = (id: string) => app.lab.getThing(id)?.name ?? id;
  const set = (next: Step[]) => {
    app.beforeMutate?.('edit steps');
    api.setSteps(next);
  };
  const patch = (i: number, s: Step) => set(list.map((x, j) => (j === i ? s : x)));
  const manual = (i: number, kind: string) => {
    const s = list[i];
    let a: StepAction | null = null;
    if (kind === 'release') a = { kind: 'release' };
    else if (kind === 'wait') a = { kind: 'wait', ms: 1000 };
    else if (kind === 'caption') {
      const text = prompt('Caption text');
      if (text) a = { kind: 'caption', title: '', text };
    } else if (kind === 'card') {
      const c = sceneCards.value[0];
      if (c) a = { kind: 'card', cardId: c.id };
      else app.toast('Ask a question first (🗳 Ask) to add a card', 'warn');
    } else if (kind === 'hideSel') {
      const id = store.selectedId.value;
      if (id) a = { kind: 'hide', ids: [id] };
      else app.toast('Select something first', 'warn');
    }
    if (a) patch(i, { ...s, actions: [...s.actions, a] });
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length) return;
    const next = [...list];
    const [s] = next.splice(from, 1);
    next.splice(to, 0, s);
    set(next);
  };
  const hidden = app.lab.things.filter((t) => t.hidden);
  return (
    <section class="step-editor" aria-label="Step editor">
      <header>
        <strong>Steps</strong>
        <button
          type="button"
          class="icon"
          aria-label="Close step editor"
          onClick={() => app.commands.run('stepEditor', { open: false })}
        >
          ✕
        </button>
      </header>
      {!ed.recording ? (
        <button type="button" class="btn" onClick={() => api.startRecording()}>
          ● Record steps
        </button>
      ) : (
        <div class="row rec">
          <button type="button" class="btn primary" onClick={() => api.capture()}>
            📸 Capture step
          </button>
          <button type="button" class="btn" onClick={() => api.finishRecording()}>
            ✓ Done
          </button>
        </div>
      )}
      {ed.recording && (
        <p class="muted small">
          Change what students see (👁 Hide, show below, gravity, caption, tools), then Capture.
        </p>
      )}
      {ed.recording && hidden.length > 0 && (
        <ul class="hidden-things" aria-label="Hidden things">
          {hidden.map((t) => (
            <li>
              <span>{t.name}</span>
              <button
                type="button"
                class="icon"
                aria-label={`Show ${t.name}`}
                onClick={() => app.commands.run('thingHidden', { id: t.id, hidden: false })}
              >
                👁
              </button>
            </li>
          ))}
        </ul>
      )}
      <ol class="step-list">
        {list.length === 0 && <li class="muted small">No steps yet.</li>}
        {list.map((s, i) => (
          <li class={i === stepIndex.value ? 'current' : ''} aria-label={`Step ${i + 1}: ${s.label}`}>
            <div class="row">
              <input
                type="text"
                aria-label={`Step ${i + 1} label`}
                value={s.label}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => patch(i, { ...s, label: (e.target as HTMLInputElement).value })}
              />
              <button
                type="button"
                class="icon"
                aria-label={`Move step ${i + 1} up`}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                ↑
              </button>
              <button
                type="button"
                class="icon"
                aria-label={`Move step ${i + 1} down`}
                disabled={i === list.length - 1}
                onClick={() => move(i, i + 1)}
              >
                ↓
              </button>
              <button
                type="button"
                class="icon danger"
                aria-label={`Delete step ${i + 1}`}
                onClick={() => set(list.filter((_, j) => j !== i))}
              >
                🗑
              </button>
            </div>
            <ul class="actions">
              {s.actions.map((a, k) => (
                <li>
                  <span>{describeAction(a, name)}</span>
                  <button
                    type="button"
                    class="icon"
                    aria-label={`Remove action ${k + 1} of step ${i + 1}`}
                    onClick={() => patch(i, { ...s, actions: s.actions.filter((_, j) => j !== k) })}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            <textarea
              aria-label={`Step ${i + 1} notes`}
              rows={2}
              placeholder="Notes for this step"
              value={s.notes ?? ''}
              onKeyDown={(e) => e.stopPropagation()}
              onChange={(e) =>
                app.commands.run('setStepNotes', { index: i, text: (e.target as HTMLTextAreaElement).value })
              }
            />
            <select
              aria-label={`Add action to step ${i + 1}`}
              value=""
              onChange={(e) => {
                const v = (e.target as HTMLSelectElement).value;
                (e.target as HTMLSelectElement).value = '';
                if (v) manual(i, v);
              }}
            >
              <option value="">＋ Action…</option>
              {MANUAL.map((m) => (
                <option value={m.id}>{m.label}</option>
              ))}
            </select>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** "Step 2/5" (HTML toolbar, not recorded). */
export function StepIndicator() {
  const n = sceneSteps.value.length;
  if (!n) return null;
  const i = stepIndex.value;
  return (
    <span class="step-indicator" aria-live="polite" title="Next/previous run steps first, then scenes">
      {i < 0 ? `Start · ${n} step${n > 1 ? 's' : ''}` : `Step ${i + 1}/${n}`}
    </span>
  );
}
