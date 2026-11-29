import '../equipment';
import { bus as globalBus, type EventBus } from '../core/events';
import { Clock } from '../core/clock';
import { store } from '../core/store';
import { makeFmt, defaultPrecision, type Precision } from '../core/format';
import type { RenderCtx, Thing } from '../core/types';
import { Lab } from '../sim/lab';
import { Renderer, type Layer } from '../render/renderer';
import type { Corner, LayoutName, Rect } from '../render/layouts';
import { LayoutComposer } from '../recording/compositor';
import { CORE_LAYERS } from '../render/layers/core';
import { View } from '../render/view';
import { perfCaps, type PerfCaps, type PerfMonitor } from '../core/perfMonitor';
import type { Recorder, RecordPipeline } from '../recording/recorder';
import type { ChunkStore } from '../recording/chunkStore';

/** Layers hidden while blanked (B). */
export const BLANK_HIDDEN = ['floor', 'things', 'vectors', 'readout', 'sound', 'menu'];
import { getTheme } from '../render/themes';
import type { Caption, Frame } from '../render/frame';
import { Commands } from './commands';
import { getDef } from '../equipment/registry';
import { runText } from '../commands/execute';
import type { InputSystem } from './input';
import type { CameraManager } from '../media/camera';
import type { CameraHandSource } from '../input/sources/CameraHandSource';
import type { CursorStyle } from '../render/cursor';
import type { RadialMenu } from './menu';
import type { SceneJSON } from '../lessons/schema';
import type { History } from '../lessons/history';
import type { MicManager } from '../media/mic';
import type { SoundFeature } from '../audio/soundFeature';
import type { FinishedStroke } from '../drawing/strokes';
import { ChalkStore } from '../drawing/chalk';
import type { LaserTrail } from '../drawing/laser';
import type { ReplayBuffer } from '../teaching/replay';
import type { Replayer } from '../teaching/replayer';
import type { StrokeTool } from '../input/tools/StrokeTool';

export type FrameHook = (now: number, realDt: number) => void;
export type StepHook = () => void;
export type FrameExtHook = (f: Frame) => void;

/** Real-time hooks run in frame-loop order (ARCHITECTURE §4). Each is isolated with try/catch. */
export interface AppHooks {
  input: FrameHook[];
  gestures: FrameHook[];
  interaction: FrameHook[];
  /** Per fixed sim step, before physics (custom sims are in Lab.step). */
  preStep: StepHook[];
  /** Per fixed sim step, after physics (teaching samples, replay buffer, stopwatch…). */
  postStep: StepHook[];
  audio: FrameHook[];
  /** Fill frame.ext before rendering. */
  frame: FrameExtHook[];
  overlay: FrameHook[];
  /** After the stage is rendered (compositor/recorder). */
  output: FrameHook[];
}

export interface WorldState {
  gName: string;
  air: boolean;
  vectors: boolean;
  showMomentum: boolean;
  caption: Caption | null;
}

/** Owns the simulation, the clock and the frame loop. UI and features attach through hooks. */
export class App {
  readonly bus: EventBus;
  readonly lab: Lab;
  readonly clock = new Clock();
  readonly commands = new Commands();
  input: InputSystem | null = null;
  /** Escape handlers (menus, dialogs); return true when they handled it. */
  escapeHandlers: (() => boolean)[] = [];
  readonly renderer = new Renderer();
  /** Window view (letterboxed stage). */
  readonly view = View.fit(1600, 900);
  readonly hooks: AppHooks = {
    input: [],
    gestures: [],
    interaction: [],
    preStep: [],
    postStep: [],
    audio: [],
    frame: [],
    overlay: [],
    output: [],
  };
  world: WorldState = { gName: 'Earth', air: false, vectors: false, showMomentum: false, caption: null };
  stageCanvas: HTMLCanvasElement | null = null;
  stageCtx: CanvasRenderingContext2D | null = null;
  /** Manual tick mode (tests): no rAF, tick(dtMs) drives frames. */
  manual = false;
  running = false;
  now = 0;
  /** Extra badge providers (paused, slow-mo, lock…). */
  badgeProviders: (() => string | null)[] = [];
  flash: { text: string; until: number } | null = null;
  themeName = 'dark';
  colorBlind = false;
  bigText = false;
  precision: Precision = { ...defaultPrecision };
  /** Max tracked hands (settings). */
  maxHands: 1 | 2 = 2;
  reducedMotion = false;
  /** Draw the theme background on the stage (false when the camera is the background). */
  stageBackground = true;
  lastFrame: Frame | null = null;
  camera: CameraManager | null = null;
  menu: RadialMenu | null = null;
  /** Shared microphone (rings, captions, recording). */
  mic: MicManager | null = null;
  sound: SoundFeature | null = null;
  /** Lesson persistence (T068). */
  lessons?: import('./lessonSetup').LessonApi;
  /** Run a pending edit-mode setup capture synchronously (modeSetup). */
  flushInitial?: () => void;
  /** Prediction card phase (cardSetup), for context-aware gestures. */
  cardPhase?: () => 'hidden' | 'asking' | 'revealed' | 'answered';
  /** Two-hand pairing stage (T084) and what a two-hand gesture on empty space does (T085). */
  twoHandStage?: import('../input/stages/twoHand').TwoHandStage;
  twoHandFallback?: import('./twoHandSetup').TwoHandFallback;
  /** Auto-framing (T093). */
  autoFrame?: import('./autoframeSetup').AutoFrameApi;
  /** Camera background segmentation (T089). */
  segmentation?: import('./segmentationSetup').SegmentationApi;
  /** Pose-hold stage (T076). */
  poses?: import('../input/stages/poses').PoseStage;
  /** Boards / slides (T074). */
  boards?: {
    set(b: import('./boardSetup').Board | null): void;
    importFiles(
      files: File[],
      mode: import('./boardSetup').ImportMode,
      opts?: { fit?: 'contain' | 'cover'; dim?: number },
    ): Promise<number>;
    /** The board image for a ref is decoded and drawable. */
    ready(ref: string): boolean;
    /** A decoded image asset ("asset:<hash>" or URL), null while loading. */
    image(ref: string): HTMLImageElement | null;
    /** The decoded side slide (board in side mode), for the Side layout. */
    sideSlide(): HTMLImageElement | null;
  };
  /** Lesson steps (T071). */
  steps?: import('./stepsSetup').StepsApi;
  /** Scene crossfade (T070). */
  transition?: import('./transitionSetup').Transition;
  /** Step playback hook (T071): handle next/prev within the scene; false → move scenes. */
  stepNav?: (dir: 1 | -1) => boolean;
  /** Scene list operations (T069). */
  scenes?: import('./scenesSetup').SceneOps;
  /** The loaded scene (notes, steps, cards, layout…); things/world live in the lab. */
  scene: SceneJSON | null = null;
  /** The scene's saved setup (`scene.initial`): what Reset (R) restores. */
  initial: SceneJSON | null = null;
  setMode: (m: 'edit' | 'present') => void = () => {};
  hands: CameraHandSource | null = null;
  /** Mirror the camera (preview + recording). */
  mirror = true;
  /** Calibrated palm-facing sign (onboarding). */
  palmSign = 1;
  /** Minimum ms between hand detections (performance mode). */
  detectIntervalMs = 0;
  /** Performance-mode caps (spec 09 §4); features read these. */
  perf: PerfCaps = perfCaps(false);
  perfMonitor: PerfMonitor | null = null;
  recorder: Recorder | null = null;
  /** Encoder pipeline factory (T034); null → NullPipeline. */
  makePipeline: (() => RecordPipeline) | null = null;
  /** The pipeline of the current/last take (diagnostics, tests). */
  lastPipeline: RecordPipeline | null = null;
  /** Force the encoder kind (tests / diagnostics); null = auto. */
  chunkStore: ChunkStore | null = null;
  /** Camera start failed (robustness shows the toast/banner with Retry). */
  onCameraFailed: ((why: 'denied' | 'error' | 'no-tracking' | 'ended') => void) | null = null;
  lastDiagnostics = '';
  onboarding: { start(v?: 'hands' | 'mouse'): void; finish(): void; next(): void } | null = null;
  forcePipeline: 'mp4' | 'webm' | null = null;
  /** Output choices from the last preflight (recorder reads them). */
  lastPreflight: { preset: string; layout: string; captions: boolean; countdown: number } | null = null;
  cursorOpts: { style: CursorStyle; inRecording: boolean } = { style: 'ring', inRecording: true };
  /** Extra per-hand progress (pose holds, dwell) for cursor rings. */
  cursorProgress: (hand: string) => { progress: number; icon?: string } | null = () => null;
  /** Finished-stroke handlers per draw tool (chalk, shape, solid… fill these in). */
  /** Chalk/arrow annotations (scene.strokes). */
  chalk = new ChalkStore();
  /** Live-class student view: positions come from the host (no local simulation). */
  liveFollow = false;
  laser: LaserTrail | null = null;
  /** Last 10 s of motion (teaching/replay). */
  replay: ReplayBuffer | null = null;
  replayer: Replayer | null = null;
  /** Particle eraser hook (water, T112): remove particles within r of p, return the count. */
  eraseParticles: ((p: { x: number; y: number }, r: number) => number) | null = null;
  /** "simulated" / "scaled for visibility" footnotes (setting). */
  footnotes = true;
  /** Axes origin when the grid/axes are on (T064), else null. */
  axesOrigin: { x: number; y: number } | null = null;
  /** Smoothed accelerations (T057). */
  accel: import('../teaching/kinematics').AccelTracker | null = null;
  strokeHandlers = new Map<string, (s: FinishedStroke) => void>();
  drawTools: Map<string, StrokeTool> | null = null;
  stats = { frames: 0, frameMs: 0, stepMs: 0, renderMs: 0, steps: 0 };
  private raf = 0;
  private last = 0;
  private fpsAcc = { t: 0, n: 0 };
  private hookErrors = new Map<string, number>();

  constructor(opts: { bus?: EventBus; manual?: boolean } = {}) {
    this.bus = opts.bus ?? globalBus;
    this.lab = new Lab({ bus: this.bus });
    this.manual = !!opts.manual;
    for (const l of CORE_LAYERS) this.renderer.add(l);
    this.badgeProviders.push(
      () => (this.clock.paused ? '⏸ PAUSED' : null),
      () => (this.clock.timeScale !== 1 ? `🐢 ${this.clock.timeScale}×` : null),
    );
    this.bus.on('thing:rescued', ({ name }) =>
      this.bus.emit('toast', { text: `🛟 ${name} left the stage, so it was put back`, kind: 'info' }),
    );
  }

  addLayer(l: Layer): void {
    this.renderer.add(l);
  }

  attachCanvas(canvas: HTMLCanvasElement): void {
    this.stageCanvas = canvas;
    this.stageCtx = canvas.getContext('2d');
  }

  /** Resize the stage canvas to its CSS box at the device pixel ratio. Physics is untouched. */
  resize(cssW: number, cssH: number, dpr = 1): void {
    if (!this.stageCanvas) return;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (this.stageCanvas.width !== w) this.stageCanvas.width = w;
    if (this.stageCanvas.height !== h) this.stageCanvas.height = h;
    const zoom = this.view.zoom;
    const focus = this.view.focus;
    this.view.resize(w, h);
    this.view.setZoom(zoom, focus);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    if (!this.manual) this.raf = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private loop = (now: number): void => {
    if (!this.running || this.manual) return;
    const dt = Math.min(Math.max(now - this.last, 0), 50);
    this.last = now;
    this.frame(now, dt);
    this.raf = requestAnimationFrame(this.loop);
  };

  /** Manual mode: advance one frame by dtMs of real time. */
  tick(dtMs = 1000 / 60): void {
    this.now += dtMs;
    this.frame(this.now, dtMs);
  }

  private run(name: string, fn: () => void): void {
    try {
      fn();
    } catch (e) {
      const n = (this.hookErrors.get(name) ?? 0) + 1;
      this.hookErrors.set(name, n);
      if (n <= 3) console.warn(`[app] ${name} failed`, e);
    }
  }

  /** One frame: input → gestures → interaction → fixed steps → audio → render → overlay → output. */
  frame(now: number, realDt: number): void {
    const t0 = performance.now();
    this.now = now;
    for (const h of this.hooks.input) this.run('input', () => h(now, realDt));
    for (const h of this.hooks.gestures) this.run('gestures', () => h(now, realDt));
    for (const h of this.hooks.interaction) this.run('interaction', () => h(now, realDt));
    this.clock.advance(realDt);
    const ts = performance.now();
    let steps = 0;
    while (this.clock.consumeStep()) {
      // A live-class student follows the host's state: no local physics.
      if (!this.liveFollow) this.simStep();
      steps++;
    }
    const tr = performance.now();
    for (const h of this.hooks.audio) this.run('audio', () => h(now, realDt));
    this.render();
    const te = performance.now();
    for (const h of this.hooks.overlay) this.run('overlay', () => h(now, realDt));
    for (const h of this.hooks.output) this.run('output', () => h(now, realDt));
    const s = this.stats;
    s.frames++;
    s.steps += steps;
    s.stepMs = s.stepMs * 0.9 + (tr - ts) * 0.1;
    s.renderMs = s.renderMs * 0.9 + (te - tr) * 0.1;
    s.frameMs = s.frameMs * 0.9 + (performance.now() - t0) * 0.1;
    this.fpsAcc.t += realDt;
    this.fpsAcc.n++;
    if (this.fpsAcc.t >= 1000) {
      store.fps.value = Math.round((this.fpsAcc.n * 1000) / this.fpsAcc.t);
      this.fpsAcc = { t: 0, n: 0 };
    }
  }

  /** One fixed 1/60 s simulation step with its hooks (also used by step(n) in tests). */
  simStep(): void {
    for (const h of this.hooks.preStep) this.run('preStep', h);
    this.lab.step();
    for (const h of this.hooks.postStep) this.run('postStep', h);
  }

  renderCtx(): RenderCtx {
    return {
      theme: getTheme(this.themeName, this.colorBlind),
      now: this.now,
      simTime: this.lab.simTime,
      selectedId: store.selectedId.value,
      hoverId: store.hoverId.value,
      bigText: this.bigText,
      recording: store.recorder.value === 'recording',
      editMode: store.mode.value === 'edit',
      reducedMotion: this.reducedMotion,
      pxScale: 1 / this.view.totalScale,
      g: this.lab.world.g,
      fmt: makeFmt(this.precision),
      origin: this.axesOrigin,
      formulas: this.precision.showFormulas,
      footnotes: this.footnotes,
      things: this.lab.things,
    };
  }

  buildFrame(): Frame {
    const rc = this.renderCtx();
    const badges = this.badgeProviders.map((p) => p()).filter((b): b is string => !!b);
    const f: Frame = {
      lab: this.lab,
      rc,
      gName: this.world.gName,
      air: this.lab.world.air,
      vectors: this.world.vectors,
      showMomentum: this.world.showMomentum,
      caption: this.world.caption,
      badges,
      flash: this.flash,
      drawBackground: this.stageBackground,
      video: this.camera?.ready ? this.camera.video : null,
      videoSize: this.camera?.size,
      mirror: this.mirror,
      grid: false,
      showReadout: true,
      selected: store.selectedId.value,
      ext: {},
    };
    for (const h of this.hooks.frame) this.run('frame', () => h(f));
    return f;
  }

  render(): void {
    const f = this.buildFrame();
    this.lastFrame = f;
    if (this.stageCtx && this.stageCanvas) {
      // The window preview is composed exactly like the output; its stage mapping drives input.
      this.windowComposer ??= new LayoutComposer(this);
      const v = this.windowComposer.compose(
        this.stageCtx,
        this.stageCanvas.width,
        this.stageCanvas.height,
        this.effectiveLayout(),
      );
      this.view.scale = v.scale;
      this.view.offsetX = v.offsetX;
      this.view.offsetY = v.offsetY;
    }
  }

  /** Blank screen (B): switches to the teacher layout (camera + chalk + cursors, spec 07 §1). */
  blanked = false;
  /** Output layout (spec 07 §1); B overrides it with 'teacher'. */
  layout: LayoutName = 'full';
  /** Teacher bubble corner (board layout). */
  bubbleCorner: Corner = 'br';
  /** Vertical layout: smoothed action region (stage px). */
  actionRegion: Rect | null = null;
  effectiveLayout(): LayoutName {
    return this.blanked ? 'teacher' : this.layout;
  }
  private windowComposer: LayoutComposer | null = null;
  /** The window preview is mid layout transition. */
  get layoutTransitioning(): boolean {
    return !!this.windowComposer?.transitioning;
  }
  blankSkip(extra: string[] = []): string[] {
    return this.blanked ? [...extra, ...BLANK_HIDDEN] : extra;
  }

  /** Render the stage into any context/view (compositor, thumbnails). */
  renderTo(g: CanvasRenderingContext2D, view: View, opts: { skip?: string[]; clear?: boolean } = {}): void {
    const f = this.lastFrame ?? this.buildFrame();
    this.renderer.render(g, view, f, { ...opts, skip: this.blankSkip(opts.skip) });
  }

  // ───── Convenience actions used by UI, keyboard, gestures and tests ─────

  select(id: string | null): void {
    store.selectedId.value = id;
  }

  /** Set an equipment property (the single path for UI/voice/phone edits; history hooks in later). */
  setThingProp(id: string, key: string, value: unknown): boolean {
    const t = this.lab.getThing(id);
    const def = t && getDef(t.type);
    if (!t || !def) return false;
    try {
      this.beforeMutate?.(`${t.name} ${key}`, `prop:${id}:${key}`);
      def.setProp(t, key, value, this.lab);
    } catch (e) {
      console.warn('[props] setProp failed', e);
      return false;
    }
    store.thingVersion.value++;
    this.bus.emit('thing:change', { id, key });
    return true;
  }

  /** Run a typed/spoken command through the parser + executor (spec 05 §10). */
  runText(text: string): boolean {
    return runText(this, text);
  }

  /** Called before any mutation (history snapshot, T029). */
  beforeMutate: ((label: string, coalesceKey?: string) => void) | null = null;
  history: History | null = null;

  selected(): Thing | undefined {
    const id = store.selectedId.value;
    return id ? this.lab.getThing(id) : undefined;
  }

  setGravity(g: number, name: string): void {
    if (g !== this.lab.world.g || name !== this.world.gName) this.beforeMutate?.(`gravity ${name}`);
    this.lab.world.g = g;
    this.world.gName = name;
    store.g.value = g;
    store.gName.value = name;
    this.bus.emit('world:change', { key: 'g' });
  }

  setAir(on: boolean): void {
    if (on !== this.lab.world.air) this.beforeMutate?.(on ? 'air on' : 'air off');
    this.lab.world.air = on;
    store.air.value = on;
    this.bus.emit('world:change', { key: 'air' });
  }

  setVectors(on: boolean): void {
    if (on !== this.world.vectors) this.beforeMutate?.(on ? 'vectors on' : 'vectors off');
    this.world.vectors = on;
    store.vectors.value = on;
    this.bus.emit('world:change', { key: 'vectors' });
  }

  pause(): void {
    this.clock.pause();
    store.paused.value = true;
    this.bus.emit('clock:pause', {});
  }

  resume(): void {
    this.clock.resume();
    store.paused.value = false;
    this.bus.emit('clock:resume', {});
  }

  togglePause(): boolean {
    if (this.clock.paused) this.resume();
    else this.pause();
    return this.clock.paused;
  }

  setTimeScale(s: number): void {
    this.clock.setTimeScale(s);
    store.timeScale.value = this.clock.timeScale;
    this.bus.emit('clock:speed', { timeScale: this.clock.timeScale });
  }

  frameStep(): void {
    if (!this.clock.paused) return;
    this.clock.frameStep();
    this.flash = { text: '+1/60 s', until: this.now + 700 };
    this.bus.emit('clock:frameStep', {});
  }

  /** Step the simulation n fixed steps immediately (tests, frame step). */
  step(n = 1): void {
    for (let i = 0; i < n; i++) this.simStep();
  }

  toast(
    text: string,
    kind: 'info' | 'warn' | 'error' | 'success' = 'info',
    action?: { label: string; run: () => void },
  ): void {
    // Toasts with an action stay longer so there's time to click.
    this.bus.emit('toast', { text, kind, action, ms: action ? 8000 : undefined });
  }
}
