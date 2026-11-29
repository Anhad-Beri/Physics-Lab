import { useEffect, useState } from 'preact/hooks';
import { store } from '../core/store';
import type { PropDef, Thing } from '../core/types';
import { getDef } from '../equipment/registry';
import { fmtNum } from '../core/format';
import type { App } from '../app/App';
import { GraphButtons } from './GraphButtons';
import { readoutFor } from '../equipment/readoutFor';

const SWATCHES = ['#7cf0c5', '#ffcf5a', '#ff8a5c', '#5ab0ff', '#c792ea', '#ff6b9a', '#eef1f7'];

/** Re-render every `ms` (live readouts). */
function useTicker(ms: number): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

function NumberField({ app, t, p }: { app: App; t: Thing; p: PropDef }) {
  const def = getDef(t.type)!;
  const v = Number(def.getProp(t, p.key));
  const [draft, setDraft] = useState<string | null>(null);
  const stepBy = (dir: 1 | -1) => {
    let next: number;
    if (p.kind === 'list' && p.list?.length) {
      const i = p.list.findIndex((x) => x >= v - 1e-9);
      const cur = i < 0 ? p.list.length - 1 : p.list[i] > v + 1e-9 && dir > 0 ? i - 1 : i;
      next = p.list[Math.max(0, Math.min(p.list.length - 1, cur + dir))];
    } else {
      const step = p.step ?? 1;
      next = Math.round((v + dir * step) / step) * step;
      if (p.min !== undefined) next = Math.max(p.min, next);
      if (p.max !== undefined) next = Math.min(p.max, next);
    }
    app.setThingProp(t.id, p.key, next);
  };
  const id = `prop-${p.key}`;
  return (
    <div class="prop-row">
      <label for={id}>{p.label}</label>
      <div class="stepper">
        <button type="button" aria-label={`Decrease ${p.label}`} onClick={() => stepBy(-1)}>
          −
        </button>
        <input
          id={id}
          type="number"
          value={draft ?? fmtNum(v, 3)}
          onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
          onBlur={() => setDraft(null)}
          step={p.step ?? 'any'}
          min={p.min}
          max={p.max}
          onChange={(e) => {
            const n = Number((e.target as HTMLInputElement).value);
            if (Number.isFinite(n)) app.setThingProp(t.id, p.key, n);
            setDraft(null);
          }}
        />
        <button type="button" aria-label={`Increase ${p.label}`} onClick={() => stepBy(1)}>
          +
        </button>
        {p.unit && <span class="unit">{p.unit}</span>}
      </div>
    </div>
  );
}

function PropField({ app, t, p }: { app: App; t: Thing; p: PropDef }) {
  const def = getDef(t.type)!;
  const v = def.getProp(t, p.key);
  const id = `prop-${p.key}`;
  switch (p.kind) {
    case 'number':
    case 'list':
      return <NumberField app={app} t={t} p={p} />;
    case 'select':
      if (p.options?.length && p.options.every((o) => o.swatch))
        return (
          <div class="prop-row">
            <span>{p.label}</span>
            <div class="chips" role="radiogroup" aria-label={p.label}>
              {p.options.map((o) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={String(v) === o.value}
                  class={String(v) === o.value ? 'chip on' : 'chip'}
                  onClick={() => app.setThingProp(t.id, p.key, o.value)}
                >
                  <span class="chip-dot" style={{ background: o.swatch }} aria-hidden="true" />
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        );
      return (
        <div class="prop-row">
          <label for={id}>{p.label}</label>
          <select
            id={id}
            value={String(v)}
            onChange={(e) => app.setThingProp(t.id, p.key, (e.target as HTMLSelectElement).value)}
          >
            {(p.options ?? []).map((o) => (
              <option value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      );
    case 'toggle':
      return (
        <div class="prop-row">
          <label for={id}>{p.label}</label>
          <input
            id={id}
            type="checkbox"
            role="switch"
            checked={!!v}
            onChange={(e) => app.setThingProp(t.id, p.key, (e.target as HTMLInputElement).checked)}
          />
        </div>
      );
    case 'color':
      return (
        <div class="prop-row">
          <span>{p.label}</span>
          <div class="swatches" role="radiogroup" aria-label={p.label}>
            {SWATCHES.map((c) => (
              <button
                type="button"
                role="radio"
                aria-checked={v === c}
                aria-label={c}
                class={v === c ? 'swatch on' : 'swatch'}
                style={{ background: c }}
                onClick={() => app.setThingProp(t.id, p.key, c)}
              />
            ))}
          </div>
        </div>
      );
    case 'action':
      return (
        <button type="button" class="btn wide" onClick={() => app.setThingProp(t.id, p.key, true)}>
          {p.label}
        </button>
      );
  }
}

/** Right panel: properties of the selection (spec 07 §6). */
export function PropsPanel({ app }: { app: App }) {
  useTicker(200);
  void store.thingVersion.value; // subscribe to prop changes
  const id = store.selectedId.value;
  const t = id ? app.lab.getThing(id) : undefined;
  if (!t) return null;
  const def = getDef(t.type);
  if (!def) return null;
  const readout = readoutFor(t, app.renderCtx());
  return (
    <aside class="panel props-panel" aria-label="Properties">
      <header>
        <strong>
          {def.icon ?? ''} {t.name}
        </strong>
        <button type="button" class="icon" aria-label="Close properties" onClick={() => app.select(null)}>
          ✕
        </button>
      </header>
      {(def.propsFor?.(t) ?? def.props).map((p) => (
        <PropField key={p.key} app={app} t={t} p={p} />
      ))}
      {readout.length > 0 && (
        <div class="readout" aria-live="polite" data-testid="readout">
          {readout.map((l) => (
            <div>{l}</div>
          ))}
        </div>
      )}
      {t.bodies.some((b) => !b.isStatic || t.frozen || t.hover) && <GraphButtons app={app} t={t} />}
      <div class="row">
        {t.bodies.some((b) => !b.isStatic || t.frozen || t.hover) && (
          <button
            type="button"
            class="btn"
            aria-pressed={t.data.trail === true}
            onClick={() => {
              app.commands.run('trail');
              store.thingVersion.value++;
            }}
          >
            〰 Trail
          </button>
        )}
        {t.bodies.some((b) => !b.isStatic || t.frozen || t.hover) && (
          <button
            type="button"
            class="btn"
            aria-pressed={t.data.strobe === true}
            onClick={() => {
              app.commands.run('strobe');
              store.thingVersion.value++;
            }}
          >
            📸 Strobe
          </button>
        )}
        <button
          type="button"
          class="btn"
          title="Hide it until a lesson step shows it"
          onClick={() => app.commands.run('thingHidden', { id: t.id, hidden: true })}
        >
          👁 Hide
        </button>
        <button type="button" class="btn" onClick={() => app.commands.run('delete')}>
          🗑 Delete
        </button>
      </div>
    </aside>
  );
}
