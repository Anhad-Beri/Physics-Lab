import { effect } from '@preact/signals';
import '../ui/styles.css';
import { App } from './App';
import { buildDemoScene } from './demoScene';
import { installTestApi } from '../testApi';
import { InputSystem } from './input';
import { registerCoreCommands } from './actions';
import { cursorsLayer, setupOverlay } from './cursors';
import { mountUi } from '../ui/mount';
import { setupMenu } from './menuSetup';
import { setupDraw } from './drawSetup';
import { setupChalk } from './chalkSetup';
import { setupLaser } from './laserSetup';
import { setupSolid } from './solidSetup';
import { setupAttach } from './attachSetup';
import { setupEraser } from './eraserSetup';
import { setupReplay } from './replaySetup';
import { setupTrails } from './trailsSetup';
import { setupVectors } from './vectorsSetup';
import { setupFbd } from './fbdSetup';
import { setupGraphs } from './graphsSetup';
import { setupEnergy } from './energySetup';
import { setupMeasure } from './measureSetup';
import { setupStopwatch } from './stopwatchSetup';
import { setupGrid } from './gridSetup';
import { setupCards } from './cardSetup';
import { setupInspect } from './inspectSetup';
import { registerPresets } from '../lessons/sceneIO';
import { setupSound } from '../audio/soundFeature';
import { bindSettings } from './applySettings';
import { setupLock } from './lockSetup';
import { setupHistory } from './historySetup';
import { setupModes } from './modeSetup';
import { setupPresentKeys } from './presentKeys';
import { setupPerf } from './perfSetup';
import { setupRecorder } from './recorderSetup';
import { setupRobustness } from './robustness';
import { setupPwa } from './pwa';
import { isOnboarded, setupOnboarding } from './onboarding';
import { setupHtmlClick } from './htmlClick';
import { store } from '../core/store';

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
  const slot = (cls: string) => {
    const el = document.createElement('div');
    el.className = cls;
    shell.appendChild(el);
    return el;
  };
  const top = slot('slot-top');
  const left = slot('slot-left');
  shell.appendChild(wrap);
  const right = slot('slot-right');
  const bottom = slot('slot-bottom');
  const layer = slot('slot-layer');
  root.appendChild(shell);

  const app = new App({ manual });
  setupRobustness(app);
  app.attachCanvas(canvas);
  registerCoreCommands(app);
  app.input = new InputSystem(app);
  app.input.attachMouse(canvas);
  app.input.attachKeyboard(window);
  bindSettings(app);
  setupLock(app);
  setupHistory(app);
  setupModes(app);
  setupPresentKeys(app);
  setupRecorder(app);
  setupOnboarding(app);
  void setupPwa(app);
  setupHtmlClick(app);
  setupSound(app);
  registerPresets();
  setupMenu(app);
  setupDraw(app);
  setupChalk(app);
  setupLaser(app);
  setupSolid(app);
  setupAttach(app);
  setupEraser(app);
  setupReplay(app);
  setupTrails(app);
  setupVectors(app);
  setupFbd(app);
  setupGraphs(app);
  setupEnergy(app);
  setupMeasure(app);
  setupStopwatch(app);
  setupGrid(app);
  setupCards(app);
  setupInspect(app);
  setupOverlay(app);
  app.addLayer(cursorsLayer(app));
  const fit = () => {
    const r = wrap.getBoundingClientRect();
    app.resize(r.width, r.height, Math.min(window.devicePixelRatio || 1, app.perf.dprCap));
  };
  setupPerf(app, fit, { deterministic: import.meta.env.MODE === 'test' && !params.has('perf') });
  new ResizeObserver(fit).observe(wrap);
  fit();
  if (params.has('demo')) buildDemoScene(app.lab);
  // Tests and ?mouse skip the start screen (mouse mode); ?start forces it.
  const skipStart = (import.meta.env.MODE === 'test' || params.has('mouse')) && !params.has('start');
  if (skipStart) store.inputMode.value = 'mouse';
  mountUi(app, { top, left, right, bottom, layer }, { start: !skipStart });
  // First run: the tutorial follows the start-screen choice (tests opt in with ?onboarding).
  const wantTour = params.has('onboarding') || (import.meta.env.MODE !== 'test' && !isOnboarded());
  if (wantTour) {
    const off = effect(() => {
      const m = store.inputMode.value;
      if (m === 'none') return;
      queueMicrotask(() => {
        off();
        app.onboarding?.start(m === 'camera' ? 'hands' : 'mouse');
      });
    });
  }
  if (import.meta.env.DEV || import.meta.env.MODE === 'test') installTestApi(app);
  app.start();
  if (manual) app.tick(0);
  return app;
}
