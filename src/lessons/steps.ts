import type { SceneJSON, StepAction } from './schema';

export type Step = SceneJSON['steps'][number];

/** Boolean scene tools that steps can switch (spec 05 §3 `tool(toggles)`). */
export const STEP_TOOLS = [
  'trails',
  'vectors',
  'accel',
  'components',
  'fbd',
  'netForce',
  'momentum',
  'grid',
] as const;
export type StepTool = (typeof STEP_TOOLS)[number];

/**
 * Visibility at scene start: an id whose first show/hide action (in step order) is `show` starts
 * hidden; one whose first is `hide` starts visible. Ids no step touches keep their saved state.
 */
export function startVisibility(steps: readonly Step[]): {
  things: Map<string, boolean>;
  strokes: Map<string, boolean>;
} {
  const things = new Map<string, boolean>();
  const strokes = new Map<string, boolean>();
  for (const s of steps)
    for (const a of s.actions) {
      if (a.kind === 'show') for (const id of a.ids) if (!things.has(id)) things.set(id, true);
      if (a.kind === 'hide') for (const id of a.ids) if (!things.has(id)) things.set(id, false);
      if (a.kind === 'chalk') {
        for (const id of a.show) if (!strokes.has(id)) strokes.set(id, true);
        for (const id of a.hide) if (!strokes.has(id)) strokes.set(id, false);
      }
    }
  return { things, strokes };
}

const visible = (s: SceneJSON) => new Set(s.things.filter((t) => !t.hidden).map((t) => t.id));
const visibleStrokes = (s: SceneJSON) => new Set(s.strokes.filter((t) => !t.hidden).map((t) => t.id));

/**
 * "Capture step": the actions that take the stage from `prev` to `now` (visibility of things and
 * chalk, world settings, caption, boolean tools). Things that only exist in `now` count as shown.
 */
export function diffStep(prev: SceneJSON, now: SceneJSON): StepAction[] {
  const out: StepAction[] = [];
  const pv = visible(prev);
  const nv = visible(now);
  const show = [...nv].filter((id) => !pv.has(id));
  const hide = [...pv].filter((id) => !nv.has(id));
  if (show.length) out.push({ kind: 'show', ids: show });
  if (hide.length) out.push({ kind: 'hide', ids: hide });
  const ps = visibleStrokes(prev);
  const ns = visibleStrokes(now);
  const cShow = [...ns].filter((id) => !ps.has(id));
  const cHide = [...ps].filter((id) => !ns.has(id));
  if (cShow.length || cHide.length) out.push({ kind: 'chalk', show: cShow, hide: cHide });
  const w: Extract<StepAction, { kind: 'setWorld' }> = { kind: 'setWorld' };
  if (prev.world.g !== now.world.g || prev.world.gName !== now.world.gName) {
    w.g = now.world.g;
    w.gName = now.world.gName;
  }
  if (prev.world.air !== now.world.air) w.air = now.world.air;
  if (prev.world.timeScale !== now.world.timeScale) w.timeScale = now.world.timeScale;
  if (Object.keys(w).length > 1) out.push(w);
  const pc = prev.caption;
  const nc = now.caption;
  if ((pc?.title ?? '') !== (nc?.title ?? '') || (pc?.text ?? '') !== (nc?.text ?? ''))
    out.push({ kind: 'caption', title: nc?.title ?? '', text: nc?.text ?? '' });
  const toggles: Record<string, boolean> = {};
  for (const k of STEP_TOOLS) if (prev.tools[k] !== now.tools[k]) toggles[k] = now.tools[k];
  if (Object.keys(toggles).length) out.push({ kind: 'tool', toggles });
  return out;
}

/** Short human summary of an action (step editor list). */
export function describeAction(a: StepAction, name: (id: string) => string = (id) => id): string {
  switch (a.kind) {
    case 'show':
      return `Show ${a.ids.map(name).join(', ')}`;
    case 'hide':
      return `Hide ${a.ids.map(name).join(', ')}`;
    case 'release':
      return a.ids?.length ? `Release ${a.ids.map(name).join(', ')}` : 'Release all';
    case 'caption':
      return a.title || a.text ? `Caption "${a.title || a.text}"` : 'Clear caption';
    case 'setWorld': {
      const parts: string[] = [];
      if (a.g !== undefined) parts.push(`g = ${a.gName ?? a.g}`);
      if (a.air !== undefined) parts.push(`air ${a.air ? 'on' : 'off'}`);
      if (a.timeScale !== undefined) parts.push(`speed ${a.timeScale}×`);
      return `World: ${parts.join(', ')}`;
    }
    case 'tool':
      return Object.entries(a.toggles)
        .map(([k, v]) => `${k} ${v ? 'on' : 'off'}`)
        .join(', ');
    case 'card':
      return 'Show prediction card';
    case 'chalk':
      return `Chalk: ${a.show.length ? `show ${a.show.length}` : ''}${a.show.length && a.hide.length ? ', ' : ''}${a.hide.length ? `hide ${a.hide.length}` : ''}`;
    case 'camera':
      return `Camera layout: ${a.layout}`;
    case 'wait':
      return `Wait ${a.ms / 1000} s`;
  }
}
