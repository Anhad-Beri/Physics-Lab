import { signal } from '@preact/signals';
import { store } from '../core/store';
import type { App } from './App';
import { ZOOM_MAX } from './zoomSetup';

/** The HTML side panel (props) is visible ('[' toggles). Never recorded either way. */
export const sidebarVisible = signal(true);
/** Help / cheat-sheet dialog open (rendered by ui/HelpDialog). */
export const helpOpen = signal(false);

const ZOOM_STEP = 1.25;

/** Presentation commands: blank screen (B / clicker), spotlight zoom keys, sidebar toggle. */
export function setupPresentKeys(app: App): void {
  app.commands.register({
    name: 'blank',
    label: 'Blank stage (teacher only)',
    keys: ['B'],
    run: () => {
      app.blanked = !app.blanked;
      store.blanked.value = app.blanked;
      app.toast(app.blanked ? '⬛ Stage hidden: press B to bring it back' : 'Stage back');
    },
  });
  const focus = () => {
    const sel = store.selectedId.value ? app.lab.getThing(store.selectedId.value) : null;
    return sel
      ? app.lab.position(sel)
      : ([...(app.input?.recognizer.hands.values() ?? [])][0]?.cursor ?? { x: 800, y: 450 });
  };
  const setZoom = (z: number) => {
    const v = Math.min(ZOOM_MAX, Math.max(1, z));
    app.view.setZoom(v, v === 1 ? undefined : focus());
    store.zoom.value = v;
  };
  app.commands.register({
    name: 'zoomIn',
    label: 'Zoom in',
    keys: ['+'],
    run: () => setZoom(app.view.zoom * ZOOM_STEP),
  });
  app.commands.register({
    name: 'zoomOut',
    label: 'Zoom out',
    keys: ['-'],
    run: () => setZoom(app.view.zoom / ZOOM_STEP),
  });
  app.commands.register({ name: 'zoomReset', label: 'Reset zoom', keys: ['0'], run: () => setZoom(1) });
  app.commands.register({
    name: 'help',
    label: 'Help: gestures and keys',
    keys: ['?', 'H'],
    run: () => (helpOpen.value = !helpOpen.value),
  });
  app.commands.register({
    name: 'toggleSidebar',
    label: 'Show / hide side panel',
    keys: ['['],
    run: () => (sidebarVisible.value = !sidebarVisible.value),
  });
}
