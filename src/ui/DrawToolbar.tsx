import type { App } from '../app/App';
import { store } from '../core/store';
import { DRAW_COLOURS, DRAW_TOOLS, DRAW_WIDTHS, drawStyle, isDrawTool } from '../drawing/tools';

/** Draw toolbar (spec 03 §2): HTML, never recorded. Shown while a draw tool is active. */
export function DrawToolbar({ app }: { app: App }) {
  const tool = store.tool.value;
  if (!isDrawTool(tool)) return null;
  const set = (id: string) => app.commands.run('tool', { tool: id });
  const annot = tool === 'chalk' || tool === 'arrow';
  return (
    <div class="panel draw-toolbar" role="toolbar" aria-label="Draw tools" aria-orientation="vertical">
      {DRAW_TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          class={`icon${tool === t.id ? ' on' : ''}`}
          aria-pressed={tool === t.id}
          aria-label={t.label}
          title={`${t.label}: ${t.hint}`}
          onClick={() => set(t.id)}
        >
          {t.icon}
        </button>
      ))}
      <hr />
      <div class="swatches col" role="radiogroup" aria-label="Colour">
        {DRAW_COLOURS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={drawStyle.colour.value === c.hex}
            aria-label={c.id}
            class={`swatch${drawStyle.colour.value === c.hex ? ' on' : ''}`}
            style={{ background: c.hex }}
            onClick={() => (drawStyle.colour.value = c.hex)}
          />
        ))}
      </div>
      <div class="widths" role="radiogroup" aria-label="Thickness">
        {DRAW_WIDTHS.map((w) => (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={drawStyle.width.value === w}
            aria-label={`Thickness ${w}`}
            class={`icon${drawStyle.width.value === w ? ' on' : ''}`}
            onClick={() => (drawStyle.width.value = w)}
          >
            <span class="width-dot" style={{ width: `${w + 2}px`, height: `${w + 2}px` }} />
          </button>
        ))}
      </div>
      {tool === 'attach' && (
        <div class="widths" role="radiogroup" aria-label="Attach with">
          {(['rope', 'rod', 'spring'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={drawStyle.attachKind.value === k}
              aria-label={k}
              title={k}
              class={`icon${drawStyle.attachKind.value === k ? ' on' : ''}`}
              onClick={() => (drawStyle.attachKind.value = k)}
            >
              {k === 'rope' ? '🪢' : k === 'rod' ? '🦯' : '➰'}
            </button>
          ))}
        </div>
      )}
      {annot && (
        <>
          <button
            type="button"
            class="small"
            aria-pressed={drawStyle.chalkFade.value === 'fade'}
            title="Chalk stays, or fades after 8 s"
            onClick={() =>
              (drawStyle.chalkFade.value = drawStyle.chalkFade.value === 'fade' ? 'stay' : 'fade')
            }
          >
            {drawStyle.chalkFade.value === 'fade' ? 'Fade 8 s' : 'Stay'}
          </button>
          <button
            type="button"
            class="small"
            onClick={() => app.commands.run('clearChalk')}
            disabled={!app.commands.has('clearChalk')}
          >
            Clear chalk
          </button>
        </>
      )}
      <button type="button" class="small" onClick={() => set('grab')} title="Back to grab (Esc)">
        ✋ Done
      </button>
    </div>
  );
}
