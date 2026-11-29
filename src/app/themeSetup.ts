import { settings, updateSettings } from '../core/settings';
import { THEMES, type ThemeName } from '../render/themes';
import type { App } from './App';

const LABELS: Record<ThemeName, string> = {
  dark: '🌌 Dark lab',
  chalkboard: '🟩 Chalkboard',
  whiteboard: '⬜ Whiteboard',
  contrast: '◐ High contrast',
};

/** Theme commands (spec 07 §3): "theme chalkboard", big text and colour-blind palette toggles. */
export function setupThemeCommands(app: App): void {
  app.commands.register({
    name: 'theme',
    label: 'Theme',
    run: (a) => {
      const n = String(a?.name ?? a?.theme ?? '') as ThemeName;
      if (!(n in THEMES)) {
        app.toast(`Themes: ${Object.keys(THEMES).join(', ')}`, 'info');
        return false;
      }
      updateSettings('display', { theme: n });
      app.toast(LABELS[n]);
      return true;
    },
  });
  const toggle = (name: 'bigText' | 'colorBlind', label: string) =>
    app.commands.register({
      name,
      label,
      run: (a) => {
        const on = typeof a?.on === 'boolean' ? a.on : !settings.value.display[name];
        updateSettings('display', { [name]: on });
        app.toast(`${label} ${on ? 'on' : 'off'}`);
        return true;
      },
    });
  toggle('bigText', 'Big text');
  toggle('colorBlind', 'Colour-blind palette');
}
