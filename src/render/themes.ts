import type { Theme } from '../core/types';

export type ThemeName = 'dark' | 'chalkboard' | 'whiteboard' | 'contrast';

const OKABE_ITO = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#000000'];

export const THEMES: Record<ThemeName, Theme> = {
  dark: {
    name: 'dark',
    bg: '#121726',
    bg2: '#0a0d15',
    grid: 'rgba(255,255,255,.045)',
    ground: 'rgba(6,9,16,.55)',
    groundLine: 'rgba(232,238,255,.55)',
    text: '#eef1f7',
    textDim: '#9aa3b5',
    accent: '#7cf0c5',
    accent2: '#ffcf5a',
    warn: '#ffb347',
    danger: '#ff6b6b',
    ok: '#7cf0c5',
    velocity: '#ffcf5a',
    accel: '#ff7ab6',
    force: '#7fb8ff',
    chalk: ['#ffffff', '#ffcf5a', '#7cf0c5', '#ff7ab6', '#7fb8ff'],
    panel: 'rgba(8,11,19,.74)',
    panelBorder: 'rgba(255,255,255,.12)',
    things: ['#5ab0ff', '#ffb347', '#c792ff', '#7cf0c5', '#ff7ab6', '#e05a5a'],
    font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    chalkTexture: false,
  },
  chalkboard: {
    name: 'chalkboard',
    structure: '#f1f0e6',
    bg: '#1f3b2d',
    bg2: '#142a1f',
    grid: 'rgba(255,255,255,.05)',
    ground: 'rgba(10,20,14,.6)',
    groundLine: 'rgba(240,240,230,.6)',
    text: '#f4f3ea',
    textDim: '#b9c4b3',
    accent: '#fff4a3',
    accent2: '#ffd27a',
    warn: '#ffc069',
    danger: '#ff8f8f',
    ok: '#b5f5c9',
    velocity: '#ffe066',
    accel: '#ffa3c8',
    force: '#a8d8ff',
    chalk: ['#f8f8f0', '#fff4a3', '#ffa3c8', '#a8d8ff', '#b5f5c9'],
    panel: 'rgba(10,22,15,.78)',
    panelBorder: 'rgba(255,255,255,.14)',
    things: ['#a8d8ff', '#ffd27a', '#d9b8ff', '#b5f5c9', '#ffa3c8', '#ff8f8f'],
    font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    chalkTexture: true,
  },
  whiteboard: {
    name: 'whiteboard',
    structure: '#4a5263',
    bg: '#f7f7f2',
    bg2: '#ecece4',
    grid: 'rgba(0,0,0,.06)',
    ground: 'rgba(40,40,50,.12)',
    groundLine: 'rgba(30,30,40,.6)',
    text: '#1d2230',
    textDim: '#5a6070',
    accent: '#0b8f6a',
    accent2: '#c27a00',
    warn: '#c26b00',
    danger: '#c62828',
    ok: '#0b8f6a',
    velocity: '#c27a00',
    accel: '#b0237a',
    force: '#1565c0',
    chalk: ['#1d2230', '#1565c0', '#c62828', '#0b8f6a', '#7b1fa2'],
    panel: 'rgba(255,255,255,.9)',
    panelBorder: 'rgba(0,0,0,.15)',
    things: ['#1565c0', '#e08a00', '#7b1fa2', '#0b8f6a', '#c2185b', '#c62828'],
    font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    chalkTexture: false,
    marker: true,
  },
  contrast: {
    name: 'contrast',
    structure: '#ffffff',
    bg: '#000000',
    bg2: '#000000',
    grid: 'rgba(255,255,255,.15)',
    ground: 'rgba(0,0,0,1)',
    groundLine: '#ffffff',
    text: '#ffffff',
    textDim: '#ffff00',
    accent: '#ffff00',
    accent2: '#00ffff',
    warn: '#ffaa00',
    danger: '#ff4040',
    ok: '#00ff00',
    velocity: '#ffff00',
    accel: '#ff00ff',
    force: '#00ffff',
    chalk: ['#ffffff', '#ffff00', '#00ffff', '#ff00ff', '#00ff00'],
    panel: 'rgba(0,0,0,.92)',
    panelBorder: '#ffffff',
    things: OKABE_ITO,
    font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    chalkTexture: false,
    lineBoost: 1.6,
  },
};

/** Apply the colour-blind-safe palette (Okabe–Ito) for objects, graphs and vectors. */
export function withColorBlindPalette(t: Theme): Theme {
  return {
    ...t,
    things: OKABE_ITO.slice(0, 7),
    velocity: '#E69F00',
    accel: '#CC79A7',
    force: '#56B4E9',
    ok: '#009E73',
    danger: '#D55E00',
  };
}

export function getTheme(name: string, colorBlind = false): Theme {
  const t = THEMES[(name as ThemeName) in THEMES ? (name as ThemeName) : 'dark'];
  return colorBlind ? withColorBlindPalette(t) : t;
}

/** CSS variables for the HTML UI, synced to the canvas theme. */
export function themeCssVars(t: Theme): Record<string, string> {
  return {
    '--bg': t.bg,
    '--bg2': t.bg2,
    '--text': t.text,
    '--muted': t.textDim,
    '--accent': t.accent,
    '--accent2': t.accent2,
    '--danger': t.danger,
    '--panel': t.panel,
    '--panel-border': t.panelBorder,
    '--font': t.font,
  };
}
