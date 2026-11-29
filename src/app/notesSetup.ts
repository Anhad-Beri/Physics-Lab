import { computed, signal } from '@preact/signals';
import type { App } from './App';
import { sceneSteps, stepIndex } from './stepsSetup';

/** Current scene notes (mirrors app.scene.notes). */
export const sceneNotes = signal('');
export const notesPanelOpen = signal(false);

export interface TeleprompterState {
  on: boolean;
  /** Scroll speed, px per second (0 = still). */
  speed: number;
  mirror: boolean;
  /** 'scroll' = continuous; 'steps' = jump to the current step's notes. */
  mode: 'scroll' | 'steps';
}

const TP_KEY = 'livelab.teleprompter';
const loadTp = (): TeleprompterState => {
  const d: TeleprompterState = { on: false, speed: 30, mirror: false, mode: 'scroll' };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TP_KEY) : null;
    return raw ? { ...d, ...JSON.parse(raw), on: false } : d;
  } catch {
    return d;
  }
};
export const teleprompter = signal<TeleprompterState>(loadTp());

export function setTeleprompter(patch: Partial<TeleprompterState>): void {
  teleprompter.value = { ...teleprompter.value, ...patch };
  try {
    const { on: _on, ...keep } = teleprompter.value;
    localStorage.setItem(TP_KEY, JSON.stringify(keep));
  } catch {
    // Storage unavailable: settings last for this session.
  }
}

/** Notes to show now: the scene's, plus the current step's (if any). */
export const currentNotes = computed(() => {
  const i = stepIndex.value;
  const step = i >= 0 ? sceneSteps.value[i] : undefined;
  return { scene: sceneNotes.value, step: step?.notes ?? '', stepLabel: step?.label ?? '' };
});

/** Speaker notes (spec 05 §5): HTML only, never drawn on the stage. */
export function setupNotes(app: App): void {
  const write = (notes: string) => {
    if (app.scene) app.scene = { ...app.scene, notes };
    if (app.initial) app.initial = { ...app.initial, notes };
    sceneNotes.value = notes;
  };
  app.bus.on('scene:load', () => {
    sceneNotes.value = app.scene?.notes ?? '';
  });
  app.commands.register({
    name: 'notes',
    label: 'Speaker notes',
    keys: ['N'],
    run: (a) => {
      notesPanelOpen.value = typeof a?.open === 'boolean' ? a.open : !notesPanelOpen.value;
    },
  });
  app.commands.register({
    name: 'teleprompter',
    label: 'Teleprompter',
    run: (a) => setTeleprompter({ on: typeof a?.on === 'boolean' ? a.on : !teleprompter.value.on }),
  });
  app.commands.register({
    name: 'setNotes',
    label: 'Set scene notes',
    run: (a) => write(String(a?.text ?? '')),
  });
  app.commands.register({
    name: 'setStepNotes',
    label: 'Set step notes',
    run: (a) => {
      const i = Number(a?.index);
      const list = sceneSteps.value;
      if (!list[i] || !app.steps) return;
      const text = String(a?.text ?? '');
      app.steps.setSteps(list.map((s, j) => (j === i ? { ...s, notes: text || undefined } : s)));
    },
  });
  app.escapeHandlers.push(() => {
    if (!teleprompter.value.on) return false;
    setTeleprompter({ on: false });
    return true;
  });
}
