import { effect } from '@preact/signals';
import { settings, type Settings } from '../core/settings';
import { GRAVITY_PRESETS } from '../core/units';
import { getTheme, themeCssVars } from '../render/themes';
import type { App } from './App';

const SMOOTHING: Record<Settings['hands']['smoothing'], { idle: number; grab: number }> = {
  low: { idle: 0.65, grab: 0.75 },
  med: { idle: 0.45, grab: 0.6 },
  high: { idle: 0.3, grab: 0.45 },
};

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
  }
  app.palmSign = s.hands.palmSign;
  app.maxHands = s.hands.maxHands;
  app.themeName = s.display.theme;
  app.colorBlind = s.display.colorBlind;
  app.bigText = s.display.bigText;
  app.cursorOpts = { style: s.display.cursorStyle, inRecording: s.display.cursorInRecording };
  app.mirror = s.display.mirror;
  app.precision = { sigFigs: s.display.sigFigs, unitStyle: 'symbol', showFormulas: s.display.formulas };
  app.detectIntervalMs = s.performance.mode === 'on' ? 66 : 0;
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
  const p = settings.value.physics;
  const g = GRAVITY_PRESETS.find((x) => x.name === p.gravity) ?? GRAVITY_PRESETS[0];
  app.setGravity(g.g, g.name);
  app.setAir(p.air);
  return effect(() => applySettings(app, settings.value));
}
