import { z } from 'zod';

/** Scene / lesson data (ARCHITECTURE §3), validated with zod and versioned. */
export const SCENE_VERSION = 1;

const vec = z.object({ x: z.number(), y: z.number() });
const finite = z.number().refine(Number.isFinite, 'must be finite');

export const SerializedThingSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  name: z.string(),
  x: finite,
  y: finite,
  angle: finite.default(0),
  vx: finite.default(0),
  vy: finite.default(0),
  frozen: z.boolean().optional(),
  hover: z.boolean().optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
  launchV: vec.optional(),
  data: z.record(z.string(), z.unknown()).default({}),
});

export const StrokeSchema = z.object({
  id: z.string(),
  points: z.array(vec),
  color: z.string(),
  width: z.number().positive(),
  kind: z.enum(['chalk', 'arrow']).default('chalk'),
  persist: z.boolean().default(true),
  /** Hidden until a step shows it (spec 05 §3). */
  hidden: z.boolean().optional(),
});

export const StepActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('show'), ids: z.array(z.string()) }),
  z.object({ kind: z.literal('hide'), ids: z.array(z.string()) }),
  z.object({ kind: z.literal('release'), ids: z.array(z.string()).optional() }),
  z.object({ kind: z.literal('caption'), title: z.string(), text: z.string() }),
  z.object({
    kind: z.literal('setWorld'),
    g: z.number().optional(),
    gName: z.string().optional(),
    air: z.boolean().optional(),
    timeScale: z.number().positive().optional(),
  }),
  z.object({ kind: z.literal('tool'), toggles: z.record(z.string(), z.boolean()) }),
  z.object({ kind: z.literal('card'), cardId: z.string() }),
  z.object({
    kind: z.literal('chalk'),
    show: z.array(z.string()).default([]),
    hide: z.array(z.string()).default([]),
  }),
  z.object({ kind: z.literal('camera'), layout: z.string() }),
  z.object({ kind: z.literal('wait'), ms: z.number().nonnegative() }),
]);

export const StepSchema = z.object({
  id: z.string(),
  label: z.string().default(''),
  /** Speaker notes for this step (optional, never recorded). */
  notes: z.string().optional(),
  actions: z.array(StepActionSchema),
});

export const PredictCardSchema = z.object({
  id: z.string(),
  question: z.string(),
  options: z.array(z.string()).min(2).max(4),
  answer: z.number().int().nonnegative().optional(),
  autoPause: z.boolean().default(true),
  thinkSeconds: z.number().min(0).max(60).optional(),
});

export const GraphSpecSchema = z.object({
  id: z.string(),
  thingId: z.string(),
  kind: z.string(),
  pinned: z.boolean().default(false),
});

export const LAYOUT_NAMES = ['full', 'board', 'side', 'teacher', 'vertical'] as const;

export const SceneSchema = z.object({
  version: z.literal(SCENE_VERSION).default(SCENE_VERSION),
  id: z.string().min(1),
  title: z.string().default('Untitled scene'),
  world: z
    .object({
      g: finite.default(9.81),
      gName: z.string().default('Earth'),
      air: z.boolean().default(false),
      timeScale: z.number().positive().max(4).default(1),
    })
    .default({ g: 9.81, gName: 'Earth', air: false, timeScale: 1 }),
  things: z.array(SerializedThingSchema).default([]),
  strokes: z.array(StrokeSchema).default([]),
  caption: z.object({ title: z.string(), text: z.string() }).optional(),
  layout: z.enum(LAYOUT_NAMES).default('full'),
  background: z
    .object({ mode: z.enum(['camera', 'blur', 'replace', 'remove', 'theme']), image: z.string().optional() })
    .default({ mode: 'camera' }),
  /** Stage background image ("asset:<hash>") or side slide (spec 05 §6). */
  board: z
    .object({
      image: z.string(),
      fit: z.enum(['contain', 'cover']).default('contain'),
      /** Darken the board so physics stays readable (0–0.8). */
      dim: z.number().min(0).max(0.8).default(0.25),
      /** 'board' = stage background; 'side' = slide beside the physics (Side layout). */
      mode: z.enum(['board', 'side']).default('board'),
    })
    .optional(),
  notes: z.string().default(''),
  steps: z.array(StepSchema).default([]),
  cards: z.array(PredictCardSchema).default([]),
  tools: z
    .object({
      trails: z.boolean().default(false),
      strobe: z.boolean().default(false),
      vectors: z.boolean().default(false),
      accel: z.boolean().default(false),
      components: z.boolean().default(false),
      fbd: z.boolean().default(false),
      netForce: z.boolean().default(false),
      stopwatch: z
        .object({ auto: z.boolean().default(false) })
        .nullable()
        .default(null),
      energy: z
        .object({ thingId: z.string().nullable(), pinned: z.boolean().default(false) })
        .nullable()
        .default(null),
      momentum: z.boolean().default(false),
      graphs: z.array(GraphSpecSchema).default([]),
      grid: z.boolean().default(false),
      origin: z.object({ x: z.number(), y: z.number() }).optional(),
    })
    .default({
      trails: false,
      strobe: false,
      vectors: false,
      accel: false,
      components: false,
      fbd: false,
      netForce: false,
      stopwatch: null,
      energy: null,
      momentum: false,
      graphs: [],
      grid: false,
    }),
});

export const LessonSchema = z.object({
  version: z.literal(SCENE_VERSION).default(SCENE_VERSION),
  id: z.string().min(1),
  title: z.string().default('Untitled lesson'),
  subject: z.literal('physics').default('physics'),
  tags: z.array(z.string()).default([]),
  scenes: z.array(SceneSchema).min(1),
  createdAt: z.number().default(() => Date.now()),
  updatedAt: z.number().default(() => Date.now()),
});

export type SceneJSON = z.infer<typeof SceneSchema>;
/** Scene input before defaults are filled in (presets and templates are written in this form). */
export type SceneInput = z.input<typeof SceneSchema>;
export type LessonJSON = z.infer<typeof LessonSchema>;
export type StepAction = z.infer<typeof StepActionSchema>;
export type Stroke = z.infer<typeof StrokeSchema>;
export type PredictCard = z.infer<typeof PredictCardSchema>;

export type Migration = (s: Record<string, unknown>) => Record<string, unknown>;

/**
 * Migrations from older versions, keyed by the version they upgrade from (v → v + 1).
 * When the schema changes incompatibly: bump SCENE_VERSION, add MIGRATIONS[old], and add a fixture
 * of the old format to tests/unit/migrations.test.ts.
 */
export const MIGRATIONS: Record<number, Migration> = {
  // v0: unversioned prototype-era scenes (no `version`, `objects` instead of `things`).
  0: (s) => {
    const { objects, ...rest } = s;
    const list = (rest.things ?? objects ?? []) as Record<string, unknown>[];
    // Prototype objects had no display name: use the type.
    return { ...rest, things: list.map((t) => ({ name: String(t.type ?? 'thing'), ...t })) };
  },
};

export class NewerVersionError extends Error {
  constructor(readonly found: number) {
    super(
      `This file was made with a newer LiveLab (format v${found}; this app reads up to v${SCENE_VERSION}). Update LiveLab to open it.`,
    );
  }
}

/** Upgrade a scene/lesson object to SCENE_VERSION, step by step. Unversioned input counts as v0 if it looks like a prototype scene. */
export function migrate(
  raw: unknown,
  migrations: Record<number, Migration> = MIGRATIONS,
  target = SCENE_VERSION,
): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  let s = { ...(raw as Record<string, unknown>) };
  let v = typeof s.version === 'number' ? s.version : 'objects' in s ? 0 : target;
  if (v > target) throw new NewerVersionError(v);
  while (v < target) {
    const m = migrations[v];
    if (!m) throw new Error(`No migration from scene format v${v}`);
    s = m(s);
    v++;
    s.version = v;
  }
  return s;
}

export function parseScene(raw: unknown): SceneJSON {
  return SceneSchema.parse(migrate(raw));
}

export function safeParseScene(raw: unknown): { ok: true; scene: SceneJSON } | { ok: false; error: string } {
  let m: unknown;
  try {
    m = migrate(raw);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const r = SceneSchema.safeParse(m);
  return r.success ? { ok: true, scene: r.data } : { ok: false, error: z.prettifyError(r.error) };
}

export function parseLesson(raw: unknown): LessonJSON {
  const l = migrate(raw) as Record<string, unknown>;
  if (Array.isArray(l?.scenes)) l.scenes = l.scenes.map((s) => migrate(s));
  return LessonSchema.parse(l);
}
