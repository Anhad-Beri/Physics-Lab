import '../ui/styles.css';
import { App } from './App';
import { buildDemoScene } from './demoScene';
import { installTestApi } from '../testApi';
import { InputSystem } from './input';
import { registerCoreCommands } from './actions';
import { cursorsLayer, setupOverlay } from './cursors';

/** Creates the DOM skeleton, the App and starts the frame loop. The Preact UI mounts around it (T019). */
export function boot(root: HTMLElement): App {
  const params = new URLSearchParams(location.search);
  const manual = params.has('manual');
  root.innerHTML = '';
  const shell = document.createElement('div');
  shell.className = 'app-shell';
  const wrap = document.createElement('div');
  wrap.className = 'stage-wrap';
  const canvas = document.createElement('canvas');
  canvas.className = 'stage';
  canvas.id = 'stage';
  canvas.setAttribute('aria-label', 'Physics stage');
  canvas.setAttribute('role', 'img');
  wrap.appendChild(canvas);
  shell.appendChild(wrap);
  root.appendChild(shell);

  const app = new App({ manual });
  app.attachCanvas(canvas);
  registerCoreCommands(app);
  app.input = new InputSystem(app);
  app.input.attachMouse(canvas);
  app.input.attachKeyboard(window);
  setupOverlay(app);
  app.addLayer(cursorsLayer(app));
  const fit = () => {
    const r = wrap.getBoundingClientRect();
    app.resize(r.width, r.height, Math.min(window.devicePixelRatio || 1, 2));
  };
  new ResizeObserver(fit).observe(wrap);
  fit();
  if (params.has('demo')) buildDemoScene(app.lab);
  if (import.meta.env.DEV || import.meta.env.MODE === 'test') installTestApi(app);
  app.start();
  if (manual) app.tick(0);
  return app;
}
