import { signal } from '@preact/signals';
import { z } from 'zod';

/** App settings (spec 09 §1): zod-validated, versioned, persisted in localStorage. */
export const SETTINGS_VERSION = 1;
export const SETTINGS_KEY = 'livelab.settings';

const GESTURES = [
  'lock',
  'fist',
  'thumbsUp',
  'peace',
  'callMe',
  'point',
  'palmSwipe',
  'flick',
  'twoHand',
] as const;
export type GestureToggle = (typeof GESTURES)[number];

const HandsSchema = z.object({
  pinchOn: z.number().min(0.18).max(0.4).default(0.28),
  holdMultiplier: z.number().min(0.5).max(2).default(1),
  gestures: z
    .object(
      Object.fromEntries(GESTURES.map((g) => [g, z.boolean().default(g !== 'flick')])) as Record<
        GestureToggle,
        z.ZodDefault<z.ZodBoolean>
      >,
    )
    .default(Object.fromEntries(GESTURES.map((g) => [g, g !== 'flick'])) as Record<GestureToggle, boolean>),
  laser: z.boolean().default(true),
  maxHands: z.union([z.literal(1), z.literal(2)]).default(2),
  smoothing: z.enum(['low', 'med', 'high']).default('med'),
  /** Cursor filter: One-Euro (speed-adaptive) or plain exponential smoothing. */
  oneEuro: z.boolean().default(true),
  palmSign: z.union([z.literal(1), z.literal(-1)]).default(1),
  leftHanded: z.boolean().default(false),
});

const DisplaySchema = z.object({
  theme: z.enum(['dark', 'chalkboard', 'whiteboard', 'contrast']).default('dark'),
  bigText: z.boolean().default(false),
  colorBlind: z.boolean().default(false),
  cursorStyle: z.enum(['ring', 'dot', 'glow', 'hidden']).default('ring'),
  cursorInRecording: z.boolean().default(true),
  mirror: z.boolean().default(true),
  /** Auto-framing: keep the teacher centred in teacher / side / vertical layouts (spec 07 §2). */
  autoFrame: z.boolean().default(false),
  /** Lighting boost for the camera (spec 07 §2). */
  lighting: z
    .object({
      mode: z.enum(['off', 'manual', 'auto']).default('off'),
      brightness: z.number().min(0.5).max(2).default(1),
      contrast: z.number().min(0.5).max(2).default(1),
      saturation: z.number().min(0).max(2).default(1),
    })
    .default({ mode: 'off', brightness: 1, contrast: 1, saturation: 1 }),
  formulas: z.boolean().default(true),
  sigFigs: z.number().int().min(2).max(5).default(3),
  units: z.enum(['m/s', 'km/h']).default('m/s'),
  /** "3.2 m/s" or "3.2 m·s⁻¹" (spec 04 §11). */
  unitStyle: z.enum(['slash', 'index']).default('slash'),
  simulatedFootnotes: z.boolean().default(true),
  /** Motion trail length (s, spec 04 §3). */
  trailSeconds: z.number().min(1).max(10).default(3),
  /** Strobe ghost interval (s). */
  strobeInterval: z.number().min(0.05).max(0.5).default(0.1),
  /** Graph rolling window (s, spec 04 §6). */
  graphWindow: z.number().min(5).max(30).default(10),
});

const PhysicsSchema = z.object({
  gravity: z.enum(['Earth', 'Moon', 'Mars', 'Jupiter', 'Zero-g']).default('Earth'),
  air: z.boolean().default(false),
  autoResumeAfterReplay: z.boolean().default(false),
  replaySeconds: z.number().min(2).max(10).default(4),
  /** Sound rings expand at the slow-motion speed (spec 04 §1). */
  ringsFollowSlowmo: z.boolean().default(true),
  /** Solid pen snaps recognized shapes (circle → ball…) (spec 03 §7). The Shape tool always snaps. */
  autoSnap: z.boolean().default(true),
  /** Two-hand resize of balls/boxes also scales mass (∝ size², areal) (spec 02 §5). */
  scaleMassWithSize: z.boolean().default(false),
});

const RecordingSchema = z.object({
  preset: z.enum(['480p', '720p', '1080p', 'vertical']).default('720p'),
  captions: z.boolean().default(true),
  burnInCaptions: z.boolean().default(false),
  countdown: z.union([z.literal(0), z.literal(3), z.literal(5)]).default(3),
  layout: z.enum(['full', 'board', 'side', 'teacher', 'vertical']).default('full'),
  /** Don't show the preflight check before recording. */
  skipPreflight: z.boolean().default(false),
  audioDevice: z.string().default(''),
  videoDevice: z.string().default(''),
});

const VoiceSchema = z.object({
  enabled: z.boolean().default(false),
  wakeWord: z.boolean().default(false),
  language: z.string().default('en-US'),
});

const LiveSchema = z.object({ brokerUrl: z.string().default('') });
const IntegrationsSchema = z.object({
  anthropicKey: z.string().default(''),
  model: z.string().default('claude-sonnet-5-5'),
});
const PerformanceSchema = z.object({ mode: z.enum(['auto', 'on', 'off']).default('auto') });

export const SettingsSchema = z.object({
  version: z.literal(SETTINGS_VERSION).default(SETTINGS_VERSION),
  hands: HandsSchema.default(HandsSchema.parse({})),
  display: DisplaySchema.default(DisplaySchema.parse({})),
  physics: PhysicsSchema.default(PhysicsSchema.parse({})),
  recording: RecordingSchema.default(RecordingSchema.parse({})),
  voice: VoiceSchema.default(VoiceSchema.parse({})),
  live: LiveSchema.default(LiveSchema.parse({})),
  integrations: IntegrationsSchema.default(IntegrationsSchema.parse({})),
  performance: PerformanceSchema.default(PerformanceSchema.parse({})),
});

export type Settings = z.infer<typeof SettingsSchema>;
export type SettingsGroup = Exclude<keyof Settings, 'version'>;
export const SETTINGS_GROUPS: SettingsGroup[] = [
  'hands',
  'display',
  'physics',
  'recording',
  'voice',
  'live',
  'integrations',
  'performance',
];
const GROUP_SCHEMAS = {
  hands: HandsSchema,
  display: DisplaySchema,
  physics: PhysicsSchema,
  recording: RecordingSchema,
  voice: VoiceSchema,
  live: LiveSchema,
  integrations: IntegrationsSchema,
  performance: PerformanceSchema,
} as const;

export const defaultSettings = (): Settings => SettingsSchema.parse({});

/**
 * Validate untrusted settings. Invalid groups fall back to their defaults one field at a time, so one
 * bad value never wipes the rest.
 */
export function parseSettings(raw: unknown): Settings {
  const full = SettingsSchema.safeParse(raw);
  if (full.success) return full.data;
  const out = defaultSettings();
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  for (const g of SETTINGS_GROUPS) {
    const val = src[g];
    if (!val || typeof val !== 'object') continue;
    const schema = GROUP_SCHEMAS[g];
    const merged: Record<string, unknown> = { ...(out[g] as Record<string, unknown>) };
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const trial = schema.safeParse({ ...merged, [k]: v });
      if (trial.success) merged[k] = (trial.data as Record<string, unknown>)[k];
    }
    (out as Record<string, unknown>)[g] = schema.parse(merged);
  }
  return out;
}

function load(): Settings {
  try {
    const s = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null;
    return s ? parseSettings(JSON.parse(s)) : defaultSettings();
  } catch {
    return defaultSettings();
  }
}

/** The live settings. Read `.value`; change with updateSettings / resetGroup / importSettings. */
export const settings = signal<Settings>(load());

function save(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* private mode / quota: settings still apply for this session */
  }
}

export function updateSettings<G extends SettingsGroup>(group: G, patch: Partial<Settings[G]>): Settings {
  const next = parseSettings({ ...settings.value, [group]: { ...settings.value[group], ...patch } });
  settings.value = next;
  save(next);
  return next;
}

export function resetGroup(group: SettingsGroup): Settings {
  const next = { ...settings.value, [group]: defaultSettings()[group] };
  settings.value = next;
  save(next);
  return next;
}

/** Export without secrets unless asked (the API key never leaves silently). */
export function exportSettings(includeSecrets = false): string {
  const s = structuredClone(settings.value);
  if (!includeSecrets) s.integrations.anthropicKey = '';
  return JSON.stringify(s, null, 2);
}

export function importSettings(json: string): Settings {
  const parsed = parseSettings(JSON.parse(json));
  // Keep the current key when the imported file has none.
  if (!parsed.integrations.anthropicKey)
    parsed.integrations.anthropicKey = settings.value.integrations.anthropicKey;
  settings.value = parsed;
  save(parsed);
  return parsed;
}

/** Re-read from storage (tests). */
export function reloadSettings(): Settings {
  settings.value = load();
  return settings.value;
}
