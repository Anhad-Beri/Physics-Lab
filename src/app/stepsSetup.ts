import { signal } from '@preact/signals';
import { store } from '../core/store';
import type { SceneJSON, StepAction } from '../lessons/schema';
import { loadScene, serializeScene } from '../lessons/sceneIO';
import { STEP_TOOLS, diffStep, startVisibility, type Step, type StepTool } from '../lessons/steps';
import { uid } from '../core/ids';
import type { App } from './App';

/** -1 = scene start (before step 1). */
export const stepIndex = signal(-1);
/** Steps of the current scene (mirrors app.scene.steps for the UI). */
export const sceneSteps = signal<Step[]>([]);
/** Step editor state (Edit mode, sidebar sub-panel). */
export const stepEditor = signal<{ open: boolean; recording: boolean }>({ open: false, recording: false });

export interface StepsApi {
  next(): boolean;
  prev(): boolean;
  reset(): void;
  setSteps(steps: Step[]): void;
  startRecording(): void;
  capture(label?: string): Step | null;
  finishRecording(): void;
}

/**
 * Steps (spec 05 §3): reveal sequences inside a scene. Next/previous run steps before scenes (via
 * app.stepNav). Stepping in Edit mode switches to Present (stepping is playback; the setup stays
 * the scene start). Previous rewinds: the setup is reloaded and earlier steps re-applied instantly.
 */
export function setupSteps(app: App): StepsApi {
  let lastSceneId: string | null = null;
  let rewinding = false;
  /** Cancels pending `wait` continuations when the step changes. */
  let runToken = 0;
  /** Recording: the setup when recording began and the state after the last captured step. */
  let recStart: SceneJSON | null = null;
  let baseline: SceneJSON | null = null;

  const steps = (): Step[] => app.scene?.steps ?? [];
  const sync = () => (sceneSteps.value = [...steps()]);

  const setTool = (k: StepTool, on: boolean) => {
    if (k === 'momentum') {
      app.world.showMomentum = on;
      return;
    }
    const cur = serializeScene(app).tools[k];
    if (cur !== on && app.commands.has(k)) app.commands.run(k, { on });
  };

  const apply = (a: StepAction) => {
    const lab = app.lab;
    switch (a.kind) {
      case 'show':
      case 'hide':
        for (const id of a.ids) {
          const t = lab.getThing(id);
          if (t) lab.setHidden(t, a.kind === 'hide');
        }
        break;
      case 'release':
        lab.release(a.ids?.length ? a.ids : undefined);
        break;
      case 'caption':
        app.world.caption = a.title || a.text ? { title: a.title, text: a.text } : null;
        break;
      case 'setWorld':
        if (a.g !== undefined) app.setGravity(a.g, a.gName ?? 'Custom');
        if (a.air !== undefined) app.setAir(a.air);
        if (a.timeScale !== undefined) app.setTimeScale(a.timeScale);
        break;
      case 'tool':
        for (const [k, v] of Object.entries(a.toggles))
          if ((STEP_TOOLS as readonly string[]).includes(k)) setTool(k as StepTool, v);
        break;
      case 'card':
        app.commands.run('cardShow', { id: a.cardId });
        break;
      case 'chalk':
        app.chalk.setHidden(a.show, false);
        app.chalk.setHidden(a.hide, true);
        break;
      case 'camera':
        if (app.commands.has('layout')) app.commands.run('layout', { layout: a.layout });
        break;
      case 'wait':
        break;
    }
  };

  /** Run a step's actions; `wait` delays the rest (unless instant, used when rewinding). */
  const runStep = (s: Step, instant: boolean) => {
    const token = ++runToken;
    const go = (from: number) => {
      for (let i = from; i < s.actions.length; i++) {
        const a = s.actions[i];
        if (a.kind === 'wait' && !instant && a.ms > 0) {
          setTimeout(() => token === runToken && go(i + 1), a.ms);
          return;
        }
        apply(a);
      }
    };
    go(0);
  };

  /** Visibility at scene start (things a future step shows are hidden). */
  const applyStart = () => {
    const v = startVisibility(steps());
    for (const [id, hidden] of v.things) {
      const t = app.lab.getThing(id);
      if (t) app.lab.setHidden(t, hidden);
    }
    for (const [id, hidden] of v.strokes) app.chalk.setHidden([id], hidden);
  };

  const reset = () => {
    runToken++;
    stepIndex.value = -1;
    applyStart();
  };

  const next = (): boolean => {
    const list = steps();
    if (stepEditor.value.recording || stepIndex.value >= list.length - 1) return false;
    if (store.mode.value === 'edit') app.setMode?.('present');
    stepIndex.value++;
    runStep(list[stepIndex.value], false);
    app.bus.emit('step:advance', { index: stepIndex.value, label: list[stepIndex.value].label });
    app.toast(
      `Step ${stepIndex.value + 1} / ${list.length}${list[stepIndex.value].label ? ` · ${list[stepIndex.value].label}` : ''}`,
    );
    return true;
  };

  const prev = (): boolean => {
    if (stepEditor.value.recording || stepIndex.value < 0 || !app.initial) return false;
    const target = stepIndex.value - 1;
    rewinding = true;
    try {
      loadScene(app, app.initial, { setInitial: false });
    } finally {
      rewinding = false;
    }
    runToken++;
    applyStart();
    const list = steps();
    for (let i = 0; i <= target; i++) runStep(list[i], true);
    stepIndex.value = target;
    app.toast(target < 0 ? 'Scene start' : `Step ${target + 1} / ${list.length}`);
    return true;
  };

  const setSteps = (list: Step[]) => {
    if (app.scene) app.scene = { ...app.scene, steps: list };
    if (app.initial) app.initial = { ...app.initial, steps: list };
    sync();
  };

  const startRecording = () => {
    if (store.mode.value !== 'edit') app.setMode?.('edit');
    app.flushInitial?.();
    recStart = app.initial ?? serializeScene(app);
    // Show the end state of the existing steps: new steps continue from there.
    reset();
    for (const s of steps()) runStep(s, true);
    stepIndex.value = steps().length - 1;
    baseline = serializeScene(app);
    stepEditor.value = { open: true, recording: true };
  };

  const capture = (label?: string): Step | null => {
    if (!stepEditor.value.recording || !baseline) return null;
    const now = serializeScene(app);
    const actions = diffStep(baseline, now);
    if (!actions.length) {
      app.toast('Nothing changed since the last step', 'warn');
      return null;
    }
    const step: Step = { id: uid('step'), label: label ?? `Step ${steps().length + 1}`, actions };
    setSteps([...steps(), step]);
    baseline = now;
    stepIndex.value = steps().length - 1;
    app.toast(`📸 Captured ${step.label}`);
    return step;
  };

  const finishRecording = () => {
    if (!stepEditor.value.recording) return;
    const live = serializeScene(app);
    const start = recStart ?? live;
    const list = steps();
    const v = startVisibility(list);
    // The setup is the scene start: start world/caption/tools, current things (new ones hidden
    // until their step), visibility as the steps need it.
    const tools = { ...live.tools };
    for (const k of STEP_TOOLS) (tools as Record<string, unknown>)[k] = start.tools[k];
    const setup: SceneJSON = {
      ...live,
      world: start.world,
      caption: start.caption,
      tools,
      steps: list,
      things: live.things.map((t) =>
        v.things.has(t.id) ? { ...t, hidden: v.things.get(t.id) || undefined } : t,
      ),
      strokes: live.strokes.map((s) =>
        v.strokes.has(s.id) ? { ...s, hidden: v.strokes.get(s.id) || undefined } : s,
      ),
    };
    stepEditor.value = { open: true, recording: false };
    recStart = baseline = null;
    loadScene(app, setup, { setInitial: true });
    stepIndex.value = -1;
  };

  app.stepNav = (dir) => (dir > 0 ? next() : prev());
  app.bus.on('scene:load', ({ id }) => {
    sync();
    if (rewinding || stepEditor.value.recording) return;
    // History restores (same scene) keep the playback position; a new scene starts at the top.
    if (id === lastSceneId) return;
    lastSceneId = id;
    if (stepEditor.value.open) stepEditor.value = { open: false, recording: false };
    reset();
  });
  const resetCmd = app.commands.get('reset');
  if (resetCmd)
    app.commands.register({
      ...resetCmd,
      run: (args) => {
        resetCmd.run(args);
        reset();
      },
    });
  app.commands.register({
    name: 'stepEditor',
    label: 'Step editor',
    run: (a) => {
      const open = typeof a?.open === 'boolean' ? a.open : !stepEditor.value.open;
      if (!open && stepEditor.value.recording) finishRecording();
      stepEditor.value = { open, recording: false };
      if (open && app.commands.has('lessonSidebar')) app.commands.run('lessonSidebar', { open: true });
    },
  });
  app.commands.register({
    name: 'thingHidden',
    label: 'Hide / show',
    run: (a) => {
      const t = app.lab.getThing(String(a?.id ?? store.selectedId.value ?? ''));
      if (!t) return;
      const hidden = typeof a?.hidden === 'boolean' ? a.hidden : !t.hidden;
      if (!!t.hidden === hidden) return;
      app.beforeMutate?.(hidden ? `hide ${t.name}` : `show ${t.name}`);
      if (hidden && store.selectedId.value === t.id) app.select(null);
      app.lab.setHidden(t, hidden);
      store.thingVersion.value++;
    },
  });
  app.commands.register({ name: 'stepRecord', label: 'Record steps', run: () => startRecording() });
  app.commands.register({
    name: 'stepCapture',
    label: 'Capture step',
    run: (a) => void capture(typeof a?.label === 'string' ? a.label : undefined),
  });
  app.commands.register({ name: 'stepDone', label: 'Finish recording steps', run: () => finishRecording() });

  const api: StepsApi = { next, prev, reset, setSteps, startRecording, capture, finishRecording };
  app.steps = api;
  return api;
}
