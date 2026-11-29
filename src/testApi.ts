import type { App } from './app/App';
import { Compositor } from './recording/compositor';
import { store } from './core/store';
import { cardView } from './app/cardSetup';
import { updateSettings } from './core/settings';
import { mainBody } from './equipment/base';
import { startCameraMode, type CameraStartResult } from './app/cameraMode';
import { FakeHandSource } from './input/sources/FakeHandSource';
import type { FakeHandSpec } from './input/synthHand';
import type { MenuEntry } from './app/menu';
import { loadScene, runPreset, serializeScene } from './lessons/sceneIO';
import type { SceneJSON } from './lessons/schema';

/** Plain-data snapshot of a thing for tests. */
function thingState(app: App, id: string) {
  const t = app.lab.getThing(id);
  if (!t) return null;
  const b = mainBody(t);
  return {
    id: t.id,
    type: t.type,
    name: t.name,
    x: b?.position.x ?? app.lab.position(t).x,
    y: b?.position.y ?? app.lab.position(t).y,
    angle: b?.angle ?? 0,
    vx: b?.velocity.x ?? 0,
    vy: b?.velocity.y ?? 0,
    speed: b ? (Math.hypot(b.velocity.x, b.velocity.y) * 60) / 100 : 0,
    frozen: !!t.frozen,
    hover: !!t.hover,
    hidden: !!t.hidden,
    data: JSON.parse(JSON.stringify(t.data)) as Record<string, unknown>,
  };
}

export interface LiveLabTestApi {
  app: App;
  /** UI store signals (read/write .value). */
  store: typeof store;
  tick(dtMs?: number, n?: number): void;
  step(n?: number): void;
  pause(): void;
  resume(): void;
  setTimeScale(s: number): void;
  add(type: string, x: number, y: number, params?: Record<string, unknown>): string;
  things(): ReturnType<typeof thingState>[];
  thing(id: string): ReturnType<typeof thingState>;
  getState(): Record<string, unknown>;
  select(id: string | null): void;
  stats(): App['stats'];
  startCamera(): Promise<CameraStartResult>;
  cameraState(): Record<string, unknown>;
  /** Play scripted hand frames (FakeHandSource) through the real pipeline. */
  playHands(frames: FakeHandSpec[][], fps?: number): void;
  handsPlaying(): boolean;
  menu(): { open: boolean; page: string; entries: MenuEntry[]; last: string | null };
  openMenu(x?: number, y?: number): void;
  stageToClient(x: number, y: number): { x: number; y: number };
  preset(id: string): boolean;
  loadScene(scene: unknown): SceneJSON;
  serializeScene(): SceneJSON;
  runText(text: string): boolean;
  sound(): { on: boolean; rings: number; level: number; hz: number; mic: string };
  // ARCHITECTURE §10 names (aliases of the above where they overlap)
  injectHands(frames: FakeHandSpec[][], fps?: number): void;
  runCommand(text: string): boolean;
  getScene(): SceneJSON;
  tool(name: string): void;
  startRecording(opts?: Record<string, unknown>): boolean;
  stopRecording(): boolean;
  /** The last finished take as base64 (e2e parses it with mp4box). */
  recordingBase64(): Promise<{
    mime: string;
    durationMs: number;
    size: number;
    b64: string;
    kind: string;
    stats: unknown;
  } | null>;
  recorderState(): string;
  /** The predict card on screen: phase, votes, the student's pick. */
  card(): { phase: string; id: string | null; votes: number[] | null; chosen: number | null };
  /** Console errors/warnings captured since load (smoke tests). */
  logs(): { level: string; text: string }[];
  /** FNV-1a hash of one recorded output frame (Compositor), for "never recorded" checks. */
  outputHash(w?: number, h?: number): string;
  /** Settings writes (spec 09 §1) for tests. */
  updateSettings: typeof updateSettings;
  /** The output frame as a PNG data URL (a fresh compositor: no transition in flight). */
  outputPNG(w?: number, h?: number): string;
  /** RGBA of one output pixel (output rendered at w×h, default 1600×900). */
  outputPixel(x: number, y: number, w?: number, h?: number): number[];
}

/** window.__livelab (dev/test builds only, ARCHITECTURE §10). Later tasks extend it. */
export function installTestApi(app: App): LiveLabTestApi {
  let fake: FakeHandSource | null = null;
  const logs: { level: string; text: string }[] = [];
  for (const level of ['error', 'warn'] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      logs.push({ level, text: args.map(String).join(' ') });
      if (logs.length > 200) logs.shift();
      orig(...args);
    };
  }
  const api: LiveLabTestApi = {
    app,
    store,
    tick(dtMs = 1000 / 60, n = 1) {
      for (let i = 0; i < n; i++) app.tick(dtMs);
    },
    step(n = 1) {
      app.step(n);
      app.render();
    },
    pause: () => app.pause(),
    resume: () => app.resume(),
    setTimeScale: (s) => app.setTimeScale(s),
    add(type, x, y, params) {
      return app.lab.add(type, { x, y }, params).id;
    },
    things: () => app.lab.things.map((t) => thingState(app, t.id)),
    thing: (id) => thingState(app, id),
    getState: () => ({
      paused: app.clock.paused,
      timeScale: app.clock.timeScale,
      simTime: app.lab.simTime,
      steps: app.lab.world.stepCount,
      g: app.lab.world.g,
      gName: app.world.gName,
      air: app.lab.world.air,
      selected: store.selectedId.value,
      tool: store.tool.value,
      mode: store.mode.value,
      count: app.lab.things.length,
      fps: store.fps.value,
    }),
    select: (id) => app.select(id),
    stats: () => ({ ...app.stats }),
    startCamera: () => startCameraMode(app),
    cameraState: () => ({
      camera: app.camera?.state ?? 'off',
      ready: !!app.camera?.ready,
      tracking: app.hands?.state ?? 'idle',
      delegate: app.hands?.delegate ?? null,
      detections: app.hands?.detections ?? 0,
      detectMs: app.hands?.detectMs ?? 0,
      error: app.hands?.error ?? app.camera?.error ?? null,
    }),
    playHands(frames, fps = 30) {
      if (!fake) {
        fake = new FakeHandSource(app.input!.settings, () => app.palmSign);
        app.input!.addSource(fake);
      }
      fake.play(frames, fps);
    },
    handsPlaying: () => !!fake?.playing,
    menu: () => {
      const m = app.menu!;
      return {
        open: m.open,
        page: m.page.kind === 'root' ? 'root' : m.page.cat,
        entries: m.open ? m.entries() : [],
        last: m.lastChoice?.id ?? null,
      };
    },
    openMenu: (x, y) => app.menu!.show(x === undefined ? undefined : { x, y: y ?? 450 }),
    stageToClient: (x, y) => app.input!.stageToClient({ x, y }),
    preset: (id) => runPreset(app, id),
    loadScene: (s) => loadScene(app, s),
    serializeScene: () => serializeScene(app),
    runText: (t) => app.runText(t),
    injectHands: (frames, fps) => api.playHands(frames, fps),
    runCommand: (t) => app.runText(t),
    getScene: () => serializeScene(app),
    tool: (name) => app.input?.setTool(name),
    startRecording: (opts) => app.commands.run('record', opts),
    stopRecording: () => app.commands.run('stop'),
    logs: () => [...logs],
    outputHash: (w = 480, h = 270) => {
      app.lastFrame = app.buildFrame();
      const c = new Compositor(app, w, h);
      c.draw();
      const d = c.canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
      let x = 0x811c9dc5;
      for (let i = 0; i < d.length; i++) x = Math.imul(x ^ d[i], 0x01000193) >>> 0;
      return x.toString(16);
    },
    updateSettings,
    outputPNG: (w = 640, h = 360) => {
      app.lastFrame = app.buildFrame();
      const c = new Compositor(app, w, h);
      c.draw();
      return c.canvas.toDataURL('image/png');
    },
    outputPixel: (x, y, w = 1600, h = 900) => {
      app.lastFrame = app.buildFrame();
      const c = new Compositor(app, w, h);
      c.draw();
      return [...c.canvas.getContext('2d')!.getImageData(Math.round(x), Math.round(y), 1, 1).data];
    },
    recorderState: () => app.recorder?.state ?? 'none',
    card: () => {
      const c = cardView.value;
      return { phase: c.phase, id: c.card?.id ?? null, votes: c.votes, chosen: c.chosen };
    },
    recordingBase64: async () => {
      const r = app.recorder?.result;
      if (!r?.blob) return null;
      const bytes = new Uint8Array(await r.blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000)
        s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const pipe = app.lastPipeline as { kind?: string; inner?: { stats?: unknown } } | null;
      return {
        mime: r.mime,
        durationMs: r.durationMs,
        size: r.size,
        b64: btoa(s),
        kind: pipe?.kind ?? '?',
        stats: pipe?.inner?.stats,
      };
    },
    sound: () => ({
      on: !!app.sound?.on,
      rings: app.sound?.rings.rings.length ?? 0,
      level: app.sound?.rings.level ?? 0,
      hz: app.sound?.rings.hz ?? 0,
      mic: app.mic?.state ?? 'off',
    }),
  };
  (window as unknown as { __livelab: LiveLabTestApi }).__livelab = api;
  return api;
}
