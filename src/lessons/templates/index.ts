import { buildTemplate, type TemplateDef } from './build';
import { MECHANICS } from './mechanics';
import { MORE } from './more';
import type { LessonJSON } from '../schema';

/** The 10 lesson templates (spec 05 §8), in teaching order. */
export const TEMPLATE_DEFS: TemplateDef[] = [...MECHANICS, ...MORE];

export const buildAllTemplates = (): LessonJSON[] => TEMPLATE_DEFS.map(buildTemplate);

export interface TemplateMeta {
  id: string;
  icon: string;
  title: string;
  summary: string;
  scenes: string[];
}

/** Picker list written to templates/index.json. */
export const templateMeta = (): TemplateMeta[] =>
  TEMPLATE_DEFS.map((d) => ({
    id: d.id,
    icon: d.icon,
    title: d.title,
    summary: d.summary,
    scenes: d.scenes.map((s) => s.title),
  }));
