import type { App } from '../app/App';
import { graphs } from '../app/graphsSetup';
import { energyBars } from '../app/energySetup';
import type { Thing } from '../core/types';
import { GRAPH_KINDS, GRAPH_META } from '../teaching/graphs';

/** "📈 Graphs" row in the properties panel: one toggle per graph kind, plus pin/dock. */
export function GraphButtons({ app, t }: { app: App; t: Thing }) {
  const mine = graphs.value.filter((g) => g.thingId === t.id);
  const kinds = GRAPH_KINDS.filter((k) => k !== 'theta' || t.type === 'pendulum');
  return (
    <div class="row graph-buttons" role="group" aria-label="Graphs">
      <span aria-hidden="true">📈</span>
      {kinds.map((k) => (
        <button
          type="button"
          class="small"
          aria-pressed={mine.some((g) => g.kind === k)}
          aria-label={`${GRAPH_META[k].title} graph`}
          onClick={() => app.commands.run('graph', { thingId: t.id, kind: k })}
        >
          {GRAPH_META[k].title.split(' ')[0]}
        </button>
      ))}
      <button
        type="button"
        class="small"
        aria-pressed={energyBars.value?.thingId === t.id}
        onClick={() => app.commands.run('energy', { thingId: t.id })}
      >
        📊 Energy
      </button>
      {mine.length > 0 && (
        <button
          type="button"
          class="small"
          aria-pressed={mine.every((g) => g.pinned)}
          onClick={() => app.commands.run('graphPin', { thingId: t.id })}
        >
          📌 Pin
        </button>
      )}
    </div>
  );
}
