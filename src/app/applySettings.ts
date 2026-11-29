import { effect } from '@preact/signals';
import { settings, type Settings } from '../core/settings';
import { GRAVITY_PRESETS } from '../core/units';
import { getTheme, themeCssVars } from '../render/themes';
import type { App } from './App';

const SMOOTHING: Record<
  Settings['hands']['smoothing'],
  { idle: number; grab: number; minCutoff: number; beta: number }
> = {
  low: { idle: 0.65, grab: 0.75, minCutoff: 2, beta: 0.02 },
  med: { idle: 0.45, grab: 0.6, minCutoff: 1, beta: 0.01 },
  high: { idle: 0.3, grab: 0.45, minCutoff: 0.5, beta: 0.005 },
};

/** Follow the OS "reduce motion" setting (spec 09 §7): decorative animations off, fades shorter. */
export function watchReducedMotion(app: App): void {
  if (typeof matchMedia === 'undefined') return;
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  const apply = () => {
    app.reducedMotion = mq.matches;
    document.documentElement.classList.toggle('reduced-motion', mq.matches);
  };
  apply();
  mq.addEventListener?.('change', apply);
}

/** Push settings into the running features. Re-runs whenever settings change. */
export function applySettings(app: App, s: Settings): void {
  const g = app.input?.settings;
  if (g) {
    g.pinchOn = s.hands.pinchOn;
    g.holdMultiplier = s.hands.holdMultiplier;
    for (const [k, v] of Object.entries(s.hands.gestures)) (g.enabled as Record<string, boolean>)[k] = v;
    g.enabled.laser = s.hands.laser;
    g.emaIdle = SMOOTHING[s.hands.smoothing].idle;
    g.emaGrab = SMOOTHING[s.hands.smoothing].grab;
    g.oneEuro = s.hands.oneEuro;
    g.euroMinCutoff = SMOOTHING[s.hands.smoothing].minCutoff;
    g.euroBeta = SMOOTHING[s.hands.smoothing].beta;
  }
  app.palmSign = s.hands.palmSign;
  app.themeName = s.display.theme;
  app.colorBlind = s.display.colorBlind;
  app.bigText = s.display.bigText;
  app.cursorOpts = { style: s.display.cursorStyle, inRecording: s.display.cursorInRecording };
  app.mirror = s.display.mirror;
  app.footnotes = s.display.simulatedFootnotes;
  app.precision = {
    sigFigs: s.display.sigFigs,
    unitStyle: s.display.unitStyle,
    showFormulas: s.display.formulas,
  };
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('big-text', s.display.bigText);
    root.classList.toggle('light', s.display.theme === 'whiteboard');
    root.classList.toggle('left-handed', s.hands.leftHanded);
    for (const [k, v] of Object.entries(themeCssVars(getTheme(s.display.theme, s.display.colorBlind))))
      root.style.setProperty(k, v);
  }
}

/** Apply now and on every change; set physics defaults once at start. */
export function bindSettings(app: App): () => void {
  watchReducedMotion(app);
  const p = settings.value.physics;
  const g = GRAVITY_PRESETS.find((x) => x.name === p.gravity) ?? GRAVITY_PRESETS[0];
  app.setGravity(g.g, g.name);
  app.setAir(p.air);
  return effect(() => applySettings(app, settings.value));
}
