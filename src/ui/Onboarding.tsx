import type { App } from '../app/App';
import { HAND_STEPS, MOUSE_STEPS, onboarding } from '../app/onboarding';

/** Onboarding card (HTML, never recorded): current step, live checklist, Next/Skip. */
export function Onboarding({ app }: { app: App }) {
  const s = onboarding.value;
  if (!s) return null;
  const steps = s.variant === 'mouse' ? MOUSE_STEPS : HAND_STEPS;
  const st = steps[s.index];
  const last = s.index === steps.length - 1;
  return (
    <aside class="onboarding panel" role="region" aria-label="Tutorial" aria-live="polite">
      <div class="ob-progress" aria-label={`Step ${s.index + 1} of ${steps.length}`}>
        {steps.map((x, i) => (
          <span key={x.id} class={i < s.index ? 'done' : i === s.index ? 'now' : ''} />
        ))}
      </div>
      <h2>{st.title}</h2>
      <p>{st.body}</p>
      {st.goals.length > 0 && (
        <ul class="ob-goals">
          {st.goals.map((g) => (
            <li key={g.id} data-goal={g.id} class={s.done.has(g.id) ? 'done' : ''}>
              <span aria-hidden="true">{s.done.has(g.id) ? '✅' : '⬜'}</span> {g.label}
            </li>
          ))}
        </ul>
      )}
      <footer class="dialog-foot">
        <button type="button" onClick={() => app.onboarding?.finish()}>
          Skip tutorial
        </button>
        <span class="spacer" />
        {last ? (
          <>
            <button type="button" onClick={() => app.commands.run('help')}>
              ? Cheat sheet
            </button>
            <button type="button" class="primary" onClick={() => app.onboarding?.next()}>
              Done: try an experiment
            </button>
          </>
        ) : (
          <button type="button" onClick={() => app.onboarding?.next()}>
            {st.goals.length ? 'Skip step' : 'Next'}
          </button>
        )}
      </footer>
    </aside>
  );
}
