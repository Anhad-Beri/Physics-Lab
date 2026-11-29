import type { App } from '../app/App';
import { banner } from '../app/robustness';

/** Persistent problem banner (HTML, never recorded): e.g. hand tracking unavailable + Retry. */
export function Banner({ app }: { app: App }) {
  const b = banner.value;
  if (!b) return null;
  return (
    <div class="banner" role="alert">
      <span>{b.text}</span>
      {b.action && (
        <button type="button" onClick={() => app.commands.run(b.action!.command)}>
          {b.action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" onClick={() => (banner.value = null)}>
        ✕
      </button>
    </div>
  );
}
