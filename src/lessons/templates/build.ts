import '../../equipment';
import { EventBus } from '../../core/events';
import { GROUND_Y, STAGE_W } from '../../core/units';
import { Lab } from '../../sim/lab';
import type { Thing } from '../../core/types';
import {
  parseLesson,
  SCENE_VERSION,
  type LessonJSON,
  type PredictCard,
  type SceneInput,
  type StepAction,
} from '../schema';

/** Stage helpers for template builders. */
export const W = STAGE_W;
export const G = GROUND_Y;
export const TOP = 150;

export interface TStep {
  label: string;
  notes?: string;
  actions: StepAction[];
}

export interface TScene {
  id: string;
  title: string;
  caption: { title: string; text: string };
  /** Speaker notes: 3–6 sentences, written for the teacher. */
  notes: string;
  world?: Partial<{ g: number; gName: string; air: boolean; timeScale: number }>;
  layout?: SceneInput['layout'];
  /** Builds the things; returns named ids for steps / tools / cards to reference. */
  build(lab: Lab): Record<string, Thing>;
  tools?(t: Record<string, Thing>): SceneInput['tools'];
  steps?(t: Record<string, Thing>): TStep[];
  cards?: Omit<PredictCard, 'autoPause'>[];
}

export interface TemplateDef {
  id: string;
  icon: string;
  title: string;
  summary: string;
  tags: string[];
  scenes: TScene[];
}

/** Fixed timestamps so generated JSON is stable. */
const STAMP = Date.UTC(2026, 10, 29);

/** Builds a template into a LessonJSON with deterministic ids. */
export function buildTemplate(def: TemplateDef): LessonJSON {
  const scenes: SceneInput[] = def.scenes.map((s) => {
    let n = 0;
    const lab = new Lab({
      bus: new EventBus(),
      g: s.world?.g ?? 9.81,
      ids: (pre = 'id') => `${s.id}-${pre}${++n}`,
    });
    const named = s.build(lab);
    const steps = (s.steps?.(named) ?? []).map((st, i) => ({ id: `${s.id}-step${i + 1}`, ...st }));
    return {
      version: SCENE_VERSION,
      id: s.id,
      title: s.title,
      world: { g: 9.81, gName: 'Earth', air: false, timeScale: 1, ...s.world },
      things: lab.serializeThings(),
      caption: s.caption,
      layout: s.layout ?? 'full',
      notes: s.notes,
      steps,
      cards: (s.cards ?? []).map((c) => ({ autoPause: true, ...c })),
      tools: s.tools?.(named),
    };
  });
  return parseLesson({
    version: SCENE_VERSION,
    id: `template-${def.id}`,
    title: `${def.icon} ${def.title}`,
    tags: ['template', ...def.tags],
    scenes,
    createdAt: STAMP,
    updatedAt: STAMP,
  });
}

/** Common step shorthands. */
export const show = (...t: Thing[]): StepAction => ({ kind: 'show', ids: t.map((x) => x.id) });
export const hide = (...t: Thing[]): StepAction => ({ kind: 'hide', ids: t.map((x) => x.id) });
export const release = (...t: Thing[]): StepAction =>
  t.length ? { kind: 'release', ids: t.map((x) => x.id) } : { kind: 'release' };
export const caption = (title: string, text: string): StepAction => ({ kind: 'caption', title, text });
export const card = (cardId: string): StepAction => ({ kind: 'card', cardId });
export const tool = (toggles: Record<string, boolean>): StepAction => ({ kind: 'tool', toggles });
export const world = (w: { g?: number; gName?: string; air?: boolean; timeScale?: number }): StepAction => ({
  kind: 'setWorld',
  ...w,
});
