import type { App } from './app/App';
import { store } from './core/store';
import { mainBody } from './equipment/base';
import { startCameraMode, type CameraStartResult } from './app/cameraMode';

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
}

/** window.__livelab (dev/test builds only, ARCHITECTURE §10). Later tasks extend it. */
export function installTestApi(app: App): LiveLabTestApi {
  const api: LiveLabTestApi = {
    app,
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
  };
  (window as unknown as { __livelab: LiveLabTestApi }).__livelab = api;
  return api;
}
