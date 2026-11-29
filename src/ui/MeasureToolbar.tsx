import type { App } from '../app/App';
import { MEASURE_MODES, measureMode } from '../app/measureSetup';
import { store } from '../core/store';

/** Measure tools (spec 04 §9): HTML, never recorded. Shown while the measure tool is active. */
export function MeasureToolbar({ app }: { app: App }) {
  if (store.tool.value !== 'measure') return null;
  return (
    <div class="panel draw-toolbar" role="toolbar" aria-label="Measure tools" aria-orientation="vertical">
      {MEASURE_MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          class={`icon${measureMode.value === m.id ? ' on' : ''}`}
          aria-pressed={measureMode.value === m.id}
          aria-label={m.label}
          title={`${m.label}: ${m.hint}`}
          onClick={() => app.commands.run('measureMode', { mode: m.id })}
        >
          {m.icon}
        </button>
      ))}
    </div>
  );
}
