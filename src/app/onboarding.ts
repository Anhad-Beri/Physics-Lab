import { signal } from '@preact/signals';
import { settings, updateSettings } from '../core/settings';
import { store } from '../core/store';
import type { Vec } from '../core/types';
import { loadScene, serializeScene } from '../lessons/sceneIO';
import type { SceneJSON } from '../lessons/schema';
import type { Layer } from '../render/renderer';
import type { App } from './App';

export const ONBOARDED_KEY = 'livelab.onboarded';

export type OnboardingVariant = 'hands' | 'mouse';

export interface OnboardingStep {
  id: string;
  title: string;
  body: string;
  /** Sub-goals shown as a checklist; the step completes when all are done. */
  goals: { id: string; label: string }[];
  /** Steps with no goals advance with the Next button. */
}

const TARGET = { x: 1150, y: 640, w: 260, h: 220 };

export const HAND_STEPS: OnboardingStep[] = [
  {
    id: 'frame',
    title: '1 · Get in the frame',
    body: 'Step back until your hands are visible. Raise a hand: the ring follows your index finger.',
    goals: [{ id: 'hand', label: 'A hand is detected' }],
  },
  {
    id: 'pinch',
    title: '2 · Pinch to grab',
    body: 'Pinch the glowing ball (thumb + index), carry it into the green box and let go.',
    goals: [
      { id: 'grab', label: 'Grab the ball' },
      { id: 'drop', label: 'Drop it in the box' },
    ],
  },
  {
    id: 'equip',
    title: '3 · Get equipment',
    body: 'Pinch and hold on empty space: a ring menu opens. Slide to “Box” and let go.',
    goals: [{ id: 'box', label: 'Add a box from the menu' }],
  },
  {
    id: 'lock',
    title: '4 · Gesture lock',
    body: 'Show your open palm to the camera and hold still for 1 s to lock gestures (talk freely!). Do it again to unlock.',
    goals: [
      { id: 'lock', label: 'Lock' },
      { id: 'unlock', label: 'Unlock' },
    ],
  },
  {
    id: 'poses',
    title: '5 · Poses',
    body: 'The ball is frozen in the air. Thumbs-up releases it. Make a fist to pause time, and again to resume.',
    goals: [
      { id: 'release', label: '👍 Release the frozen ball' },
      { id: 'pause', label: '✊ Pause' },
      { id: 'resume', label: '✊ Resume' },
    ],
  },
  {
    id: 'record',
    title: '6 · Record and shortcuts',
    body: 'The ● button (or F9) records the stage and your camera. Press ? any time for all gestures and keys.',
    goals: [],
  },
];

export const MOUSE_STEPS: OnboardingStep[] = [
  {
    id: 'pinch',
    title: '1 · Drag and throw',
    body: 'Drag the glowing ball with the mouse into the green box and let go. Flick to throw.',
    goals: [
      { id: 'grab', label: 'Grab the ball' },
      { id: 'drop', label: 'Drop it in the box' },
    ],
  },
  {
    id: 'equip',
    title: '2 · Get equipment',
    body: 'Click and hold on empty space (or press E): a ring menu opens. Choose “Box”.',
    goals: [{ id: 'box', label: 'Add a box from the menu' }],
  },
  {
    id: 'poses',
    title: '3 · Keyboard',
    body: 'Space releases the frozen ball. P pauses time, P again resumes.',
    goals: [
      { id: 'release', label: 'Space: release' },
      { id: 'pause', label: 'P: pause' },
      { id: 'resume', label: 'P: resume' },
    ],
  },
  {
    id: 'record',
    title: '4 · Record and shortcuts',
    body: 'The ● button (or F9) records. Press ? any time for the cheat sheet.',
    goals: [],
  },
];

export interface OnboardingState {
  variant: OnboardingVariant;
  index: number;
  done: Set<string>;
}

export const onboarding = signal<OnboardingState | null>(null);

export function isOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === '1';
  } catch {
    return true;
  }
}

const inTarget = (p: Vec) =>
  p.x > TARGET.x && p.x < TARGET.x + TARGET.w && p.y > TARGET.y && p.y < TARGET.y + TARGET.h;

/**
 * Interactive onboarding (spec 09 §2). Runs in a sandbox scene (the user's scene is restored after)
 * and completes goals from real app events, so hands, mouse and keyboard all work.
 */
export function setupOnboarding(app: App): { start(v?: OnboardingVariant): void; finish(): void } {
  let saved: SceneJSON | null = null;
  let ballId: string | null = null;
  let palmSince: number | null = null;
  const offs: (() => void)[] = [];

  const steps = () => (onboarding.value?.variant === 'mouse' ? MOUSE_STEPS : HAND_STEPS);
  const step = () => (onboarding.value ? steps()[onboarding.value.index] : null);
  const mark = (goal: string, stepId?: string) => {
    const s = onboarding.value;
    const st = step();
    if (!s || !st || (stepId && st.id !== stepId)) return;
    if (!st.goals.some((g) => g.id === goal) || s.done.has(goal)) return;
    const done = new Set(s.done).add(goal);
    onboarding.value = { ...s, done };
    if (st.goals.every((g) => done.has(g.id))) setTimeout(() => advance(), 600);
  };
  const enterStep = () => {
    const st = step();
    if (!st) return;
    if (app.clock.paused && st.id !== 'poses') app.resume();
    if (st.id === 'pinch') {
      const b = app.lab.add('ball', { x: 720, y: 420 }, { mass: 1, hover: true });
      ballId = b.id;
    }
    if (st.id === 'poses') {
      const b = app.lab.add('ball', { x: 800, y: 250 }, { frozen: true });
      ballId = b.id;
    }
  };
  const advance = () => {
    const s = onboarding.value;
    if (!s) return;
    if (s.index + 1 >= steps().length) return finish();
    onboarding.value = { ...s, index: s.index + 1, done: new Set() };
    enterStep();
  };

  const start = (v?: OnboardingVariant) => {
    if (onboarding.value) return;
    const variant = v ?? (store.inputMode.value === 'camera' ? 'hands' : 'mouse');
    saved = serializeScene(app);
    loadScene(app, { ...saved, things: [], caption: undefined }, { setInitial: false });
    onboarding.value = { variant, index: 0, done: new Set() };
    enterStep();
    offs.push(
      app.bus.on('thing:change', (e) => {
        if (e.key !== 'grab' || e.id !== ballId) return;
        const t = app.lab.getThing(e.id);
        if (t && inTarget(app.lab.position(t))) mark('drop', 'pinch');
      }),
      app.bus.on('gesture:event', (e) => {
        if (e.kind === 'grabStart') mark('grab', 'pinch');
        if (e.kind === 'lock') mark('lock', 'lock');
        if (e.kind === 'unlock') mark('unlock', 'lock');
      }),
      app.bus.on('thing:add', (e) => {
        if (e.type === 'box') mark('box', 'equip');
      }),
      app.bus.on('release', (e) => {
        if (ballId && e.ids.includes(ballId)) mark('release', 'poses');
      }),
      app.bus.on('clock:pause', () => mark('pause', 'poses')),
      app.bus.on('clock:resume', () => {
        if (onboarding.value?.done.has('pause')) mark('resume', 'poses');
      }),
    );
    // Frame check + palm-facing calibration (step 4).
    const hook = (now: number) => {
      const st = step();
      if (!st) return;
      const hands = [...(app.input?.recognizer.hands.values() ?? [])].filter(
        (h) => h.source !== 'mouse' && h.source !== 'touch',
      );
      if (st.id === 'frame' && hands.length) mark('hand', 'frame');
      if (st.id === 'lock') {
        // An open palm that reads as "away" for 1.5 s while the user is asked to face it → flip the sign.
        const away = hands.find((h) => h.frame.pose === 'palm' && h.frame.palmFacing === false);
        if (away && !app.input?.recognizer.locked) {
          palmSince ??= now;
          if (now - palmSince > 1500) {
            palmSince = null;
            updateSettings('hands', { palmSign: settings.value.hands.palmSign === 1 ? -1 : 1 });
            app.toast('✋ Palm direction calibrated for your camera', 'success');
          }
        } else palmSince = null;
      }
    };
    app.hooks.overlay.push(hook);
    offs.push(() => {
      const i = app.hooks.overlay.indexOf(hook);
      if (i >= 0) app.hooks.overlay.splice(i, 1);
    });
  };

  const finish = (complete = true) => {
    if (!onboarding.value) return;
    for (const o of offs.splice(0)) o();
    onboarding.value = null;
    if (app.input?.recognizer.locked) app.input.recognizer.locked = false;
    store.gestureLocked.value = false;
    if (app.clock.paused) app.resume();
    if (saved) loadScene(app, saved, { setInitial: false });
    saved = null;
    ballId = null;
    try {
      localStorage.setItem(ONBOARDED_KEY, '1');
    } catch {
      /* private mode */
    }
    if (complete) app.commands.run('experiments');
  };

  const layer: Layer = {
    name: 'onboarding',
    order: 45,
    enabled: () => step()?.id === 'pinch',
    draw(c, f) {
      c.save();
      c.strokeStyle = f.rc.theme.accent;
      c.fillStyle = 'rgba(124,240,197,0.12)';
      c.lineWidth = 4;
      c.setLineDash([14, 10]);
      c.fillRect(TARGET.x, TARGET.y, TARGET.w, TARGET.h);
      c.strokeRect(TARGET.x, TARGET.y, TARGET.w, TARGET.h);
      c.restore();
      const b = ballId ? app.lab.getThing(ballId) : null;
      if (b) {
        const p = app.lab.position(b);
        const pulse = app.reducedMotion ? 0.7 : 0.5 + 0.5 * Math.sin(app.now / 250);
        c.save();
        c.strokeStyle = `rgba(255,207,90,${0.4 + 0.5 * pulse})`;
        c.lineWidth = 6;
        c.beginPath();
        c.arc(p.x, p.y, 48 + pulse * 10, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
    },
  };
  app.addLayer(layer);
  app.commands.register({
    name: 'onboarding',
    label: 'Quick start tutorial',
    run: (a) => start(a?.variant as OnboardingVariant | undefined),
  });
  app.commands.register({
    name: 'resetOnboarding',
    label: 'Reset onboarding',
    run: () => {
      try {
        localStorage.removeItem(ONBOARDED_KEY);
      } catch {
        /* ignore */
      }
      app.toast('The tutorial will show next time you start LiveLab');
    },
  });
  app.onboarding = { start, finish: () => finish(false), next: advance };
  return { start, finish: () => finish(false) };
}
