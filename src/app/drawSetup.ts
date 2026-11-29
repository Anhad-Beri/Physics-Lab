import { store } from '../core/store';
import type { FinishedStroke } from '../drawing/strokes';
import { DRAW_CYCLE, DRAW_TOOLS, drawStyle, isDrawTool, type DrawToolId } from '../drawing/tools';
import { StrokeTool } from '../input/tools/StrokeTool';
import type { Layer } from '../render/renderer';
import type { App } from './App';

/** Per-tool stroke handlers; later tasks (chalk, shapes, attach…) fill these in. */
export type StrokeHandler = (s: FinishedStroke) => void;

/**
 * Draw tools (spec 03 §2, spec 02 §5): one StrokeTool per draw mode, D cycles, C/X/M jump,
 * Escape → grab (escape command), the ✏️ button / menu "Draw" return to the last draw tool.
 * Live previews are drawn on the stage (recorded, like cursors).
 */
export function setupDraw(app: App): Map<DrawToolId, StrokeTool> {
  const input = app.input!;
  const tools = new Map<DrawToolId, StrokeTool>();
  const warned = new Set<string>();
  for (const info of DRAW_TOOLS) {
    const tool = new StrokeTool({
      name: info.id,
      kind: info.kind,
      dashed: info.kind === 'physical',
      colour: () => (info.kind === 'physical' ? app.renderCtx().theme.accent : drawStyle.colour.value),
      width: () => (info.kind === 'physical' ? 4 : drawStyle.width.value),
      now: () => app.now,
      onStroke: (s) => {
        const h = app.strokeHandlers.get(info.id);
        if (h) h(s);
        else if (!warned.has(info.id)) {
          warned.add(info.id);
          app.toast(`${info.icon} ${info.label} drawing arrives in a later build`, 'info');
        }
      },
      // A tap in draw mode selects the thing under it (spec 03 §1).
      onTap: (at) => {
        const t = app.lab.thingAt(at);
        app.select(t?.thing.id ?? null);
      },
    });
    tools.set(info.id, tool);
    input.interaction.addTool(tool);
  }
  // Measure placeholder until the measure tools land (T05x); keeps M and the toolbar button working.
  if (!input.interaction.tools.has('measure'))
    input.interaction.addTool(
      new StrokeTool({
        name: 'measure',
        kind: 'physical',
        dashed: true,
        colour: () => app.renderCtx().theme.accent2,
        now: () => app.now,
        onStroke: (s) => app.strokeHandlers.get('measure')?.(s),
        onTap: (at) => app.select(app.lab.thingAt(at)?.thing.id ?? null),
      }),
    );

  // 'draw' (toolbar ✏️, menu Draw) → the last draw tool used.
  const prevSet = input.setTool.bind(input);
  input.setTool = (name: string) => {
    const n = name === 'draw' ? drawStyle.last.value : name;
    if (isDrawTool(n)) drawStyle.last.value = n;
    prevSet(n);
  };
  app.commands.register({
    name: 'drawCycle',
    label: 'Draw tool cycle',
    keys: ['D'],
    run: () => {
      const cur = store.tool.value as string;
      const i = DRAW_CYCLE.indexOf(cur as DrawToolId);
      const last = drawStyle.last.value;
      // Outside the cycle (grab, eraser…): back to the last draw tool if it cycles, else Solid.
      if (i < 0) input.setTool(DRAW_CYCLE.includes(last) ? last : 'solid');
      else input.setTool(DRAW_CYCLE[(i + 1) % DRAW_CYCLE.length]);
    },
  });

  const layer: Layer = {
    name: 'strokePreview',
    order: 125,
    enabled: () => isDrawTool(store.tool.value) || store.tool.value === 'measure',
    draw(c, f) {
      const t = input.interaction.tools.get(store.tool.value);
      if (t instanceof StrokeTool) t.drawPreview(c, f.rc.pxScale);
    },
  };
  app.addLayer(layer);
  app.drawTools = tools;
  return tools;
}
