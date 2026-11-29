import type { App } from '../app/App';
import { MEASURE_MODES, measureMode } from '../app/measureSetup';
import { store } from '../core/store';
import { gridOn } from '../app/gridSetup';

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
      <hr />
      <button
        type="button"
        class={`icon${gridOn.value ? ' on' : ''}`}
        aria-pressed={gridOn.value}
        aria-label="Grid and axes"
        title="Grid and axes: drag the origin to move it"
        onClick={() => app.commands.run('grid')}
      >
        ▦
      </button>
    </div>
  );
}
