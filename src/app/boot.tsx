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
import { setupLauncher } from './launcherSetup';
import { setupSpeaker } from './speakerSetup';
import { setupVoice } from './voiceSetup';
import { setupPhone } from './phoneSetup';
import { setupTemplates } from './templatesSetup';
import { setupOrbit } from './orbitSetup';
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
import { setupLessons } from './lessonSetup';
import { setupScenes } from './scenesSetup';
import { setupSteps } from './stepsSetup';
import { setupNotes } from './notesSetup';
import { setupBoards } from './boardSetup';
import { setupPoses } from './posesSetup';
import { setupPoseActions } from './poseActions';
import { setupFlick } from './flickSetup';
import { setupTwoHand } from './twoHandSetup';
import { setupZoom } from './zoomSetup';
import { setupLayout } from './layoutSetup';
import { setupSegmentation } from './segmentationSetup';
import { setupThemeCommands } from './themeSetup';
import { setupLighting } from './lightingSetup';
import { setupAutoFrame } from './autoframeSetup';
import { setupOutputWindow } from './outputWindow';
import { setupRehearse } from './rehearseSetup';
import { setupTransition } from './transitionSetup';
import { registerPresets } from '../lessons/sceneIO';
import { setupSound } from '../audio/soundFeature';
import { bindSettings } from './applySettings';
import { setupLock } from './lockSetup';
import { setupHistory } from './historySetup';
import { setupModes } from './modeSetup';
import { setupPresentKeys } from './presentKeys';
import { setupPerf } from './perfSetup';
import { setupRecorder } from './recorderSetup';
import { setupEventLog } from './eventLogSetup';
import { setupCaptions } from './captionsSetup';
import { setupTrim } from './trimSetup';
import { setupThumbnail } from './thumbnailSetup';
import { setupExport } from './exportSetup';
import { setupAiQuiz } from './aiQuizSetup';
import { setupShare } from './shareSetup';
import { setupLive } from './liveSetup';
import { setupLiveVotes } from './liveVotesSetup';
import { setupRobustness } from './robustness';
import { setupPwa } from './pwa';
import { isOnboarded, setupOnboarding } from './onboarding';
import { setupHtmlClick } from './htmlClick';
import { store } from '../core/store';
import { studentMode } from './studentMode';
import { LessonStore } from '../lessons/lessonStore';

/** Creates the DOM skeleton, the App and starts the frame loop. The Preact UI mounts around it (T019). */
export interface BootOptions {
  /** Student play mode (student.html, spec 08 §3): same engine and tools, no teacher-only features. */
  student?: boolean;
}

export function boot(root: HTMLElement, bootOpts: BootOptions = {}): App {
  const student = !!bootOpts.student;
  studentMode.on = student;
  const teacher = (fn: () => void) => {
    if (!student) fn();
  };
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
  canvas.tabIndex = 0;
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
  // Keyboard users can jump straight to the stage (spec 09 §7).
  const skip = document.createElement('a');
  skip.className = 'skip-link';
  skip.href = '#stage';
  skip.textContent = 'Skip to the stage';
  skip.addEventListener('click', (e) => {
    e.preventDefault();
    canvas.focus();
  });
  root.appendChild(skip);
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
  setupPoses(app);
  setupPoseActions(app);
  setupFlick(app);
  setupTwoHand(app);
  setupZoom(app);
  setupLayout(app);
  teacher(() => setupSegmentation(app));
  setupThemeCommands(app);
  setupLighting(app);
  teacher(() => setupAutoFrame(app));
  teacher(() => setupOutputWindow(app));
  setupHistory(app);
  setupModes(app);
  setupPresentKeys(app);
  // Recording and everything that follows a take is the teacher's (students never record).
  teacher(() => {
    setupRecorder(app);
    setupEventLog(app);
    setupCaptions(app);
    setupTrim(app);
    setupThumbnail(app);
    setupExport(app);
    setupAiQuiz(app);
    setupOnboarding(app);
  });
  void setupPwa(app);
  setupHtmlClick(app);
  setupSound(app);
  registerPresets();
  setupMenu(app);
  setupLauncher(app);
  teacher(() => {
    setupSpeaker(app);
    setupVoice(app);
    setupPhone(app);
    setupTemplates(app);
    setupShare(app);
    setupLive(app);
    setupLiveVotes(app);
  });
  setupOrbit(app);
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
  // Students keep their own copy of shared lessons (never the teacher's library).
  setupLessons(
    app,
    student
      ? { store: new LessonStore('livelab-student'), restore: false }
      : {
          restore: !params.has('demo'),
          // First run opens the welcome tour (not in tests unless ?welcome; never on demo pages).
          welcome: (import.meta.env.MODE !== 'test' || params.has('welcome')) && !params.has('demo'),
        },
  );
  setupTransition(app);
  setupScenes(app);
  setupSteps(app);
  teacher(() => setupNotes(app));
  setupBoards(app);
  teacher(() => setupRehearse(app));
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
  // Students start with mouse/touch (the camera is an opt-in toggle).
  const skipStart =
    student || ((import.meta.env.MODE === 'test' || params.has('mouse')) && !params.has('start'));
  if (skipStart) store.inputMode.value = 'mouse';
  mountUi(app, { top, left, right, bottom, layer }, { start: !skipStart, student });
  // First run: the tutorial follows the start-screen choice (tests opt in with ?onboarding).
  const wantTour =
    !student && (params.has('onboarding') || (import.meta.env.MODE !== 'test' && !isOnboarded()));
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
