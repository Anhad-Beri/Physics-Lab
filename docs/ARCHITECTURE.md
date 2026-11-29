# LiveLab architecture

## 1. Folder structure
```
livelab/
├─ index.html            # teacher app
├─ phone.html            # phone remote (T116)
├─ student.html          # student play / live view (T124–T126)
├─ package.json  tsconfig.json  vite.config.ts  vitest.config.ts  playwright.config.ts
├─ .eslintrc.cjs  .prettierrc  .gitignore
├─ scripts/
│  └─ fetch-models.mjs   # downloads MediaPipe models + copies wasm into public/
├─ public/
│  ├─ models/            # hand_landmarker.task, blaze_face_short_range.tflite, selfie_segmenter.tflite
│  ├─ wasm/              # copied from node_modules/@mediapipe/tasks-vision/wasm
│  └─ backgrounds/       # chalkboard.jpg, lab.jpg (generate procedurally if no assets)
├─ src/
│  ├─ main.ts            # bootstraps App
│  ├─ app/App.ts         # wires modules together, owns the frame loop
│  ├─ core/              # types.ts, events.ts (typed EventBus), store.ts (signals), clock.ts,
│  │                     # units.ts, math.ts (vec ops), ids.ts, settings.ts, featureFlags.ts
│  ├─ physics/           # world.ts (Matter wrapper), contacts.ts, forces/{surfaceFriction,air,
│  │                     # springs,ropes,buoyancy,fields,centralGravity}.ts, replayBuffer.ts, measure.ts
│  ├─ equipment/         # registry.ts, base.ts, materials.ts + one file per type (see spec 01)
│  │  ├─ circuit/        # model.ts, solver.ts (MNA), components.ts, board.ts
│  │  ├─ optics/         # rays.ts, mirror.ts, lens.ts, prism.ts, block.ts, source.ts
│  │  └─ waves/          # tank.ts (FDTD), string.ts, slinky.ts, doppler.ts, speaker.ts
│  ├─ input/
│  │  ├─ sources/        # CameraHandSource, MouseSource, KeyboardSource, ClickerSource,
│  │  │                  # VoiceSource, PhoneRemoteSource, FakeHandSource
│  │  ├─ handPose.ts     # landmarks → features + pose classification
│  │  ├─ gestureRecognizer.ts  # per-hand state machines → semantic gesture events
│  │  ├─ interaction.ts  # routes gesture events to the active Tool, HTML click-through
│  │  └─ tools/          # GrabTool, DrawTool, EraserTool, MeasureTool, AttachTool,
│  │                     # TwoHandTool, InspectTool, LaserTool
│  ├─ drawing/           # smoothing.ts (Chaikin, RDP), recognizer.ts, strokes.ts, convert.ts
│  ├─ teaching/          # trails, strobe, graphs, energyBars, fbd, stopwatch, speedGate,
│  │                     # predictCard, replay, precision
│  ├─ lessons/           # schema.ts (zod), serializer.ts, history.ts (undo), lessonStore.ts,
│  │                     # steps.ts, pdfImport.ts, templates/*.json, autosave.ts
│  ├─ render/            # renderer.ts, view.ts, layers/*.ts, themes.ts, compositor.ts,
│  │                     # segmentation.ts, cursor.ts, text.ts, icons.ts
│  ├─ audio/             # mic.ts (shared mic stream + analyser), soundRings.ts, tone.ts
│  ├─ record/            # recorder.ts (state machine), encoderMp4.ts, fallbackWebm.ts,
│  │                     # chunkStore.ts, recovery.ts, eventLog.ts, chapters.ts, captions.ts,
│  │                     # srt.ts, trim.ts, thumbnail.ts, exportBundle.ts
│  ├─ live/              # peer.ts, protocol.ts, phoneRemote.ts, liveHost.ts, share.ts, votes.ts
│  ├─ integrations/      # classroom.ts (share URL), aiQuiz.ts
│  ├─ ui/                # Preact components (see spec 07 §6)
│  ├─ phone/             # phone.html entry + UI
│  ├─ student/           # student.html entry + UI
│  └─ testApi.ts         # window.__livelab (dev/test only)
└─ tests/
   ├─ unit/  physics/  gestures/  fixtures/  e2e/
```

## 2. Core types (sketch; refine as needed)
```ts
// core/types.ts
export type Vec = { x: number; y: number };
export type ThingId = string;

export interface Thing {
  id: ThingId;
  type: string;                    // registry key, e.g. 'simple', 'ramp', 'pulley'
  name: string;
  bodies: Matter.Body[];           // may be empty (circuit, optics, wave tank)
  constraints: Matter.Constraint[];
  data: Record<string, unknown>;   // type-specific state (serializable)
  frozen?: boolean;                // static until Release
  hover?: boolean;                 // "equipped": floating until first grab
  hidden?: boolean;                // for lesson steps
  locked?: boolean;                // can't be grabbed (template scaffolding)
}

export interface PropDef {
  key: string; label: string; unit?: string;
  kind: 'number' | 'list' | 'toggle' | 'select' | 'color';
  min?: number; max?: number; step?: number; list?: number[]; options?: { value: string; label: string }[];
}

export interface EquipmentDef {
  type: string; label: string; icon: string; category: Category;
  synonyms: string[];                       // for the command parser and voice
  menu?: boolean;                           // show in the equip menu
  create(ctx: EquipCtx, at: Vec, params?: Record<string, unknown>): Thing;
  serialize(t: Thing): SerializedThing;
  deserialize(ctx: EquipCtx, s: SerializedThing): Thing;
  draw(g: CanvasRenderingContext2D, t: Thing, rc: RenderCtx): void;
  hitTest?(t: Thing, p: Vec): Hit | null;   // default: Matter Query.point on bodies
  props: PropDef[];
  getProp(t: Thing, key: string): unknown;
  setProp(t: Thing, key: string, value: unknown): void;
  readout?(t: Thing, rc: RenderCtx): string[]; // live numbers (canvas + panel)
  step?(t: Thing, dt: number, ctx: EquipCtx): void; // custom simulation per fixed step
  onTap?(t: Thing, hit: Hit, ctx: EquipCtx): boolean; // e.g. circuit switch
  twoHand?(t: Thing, g: TwoHandGesture, ctx: EquipCtx): string | void; // stretch / rotate (relative), returns label
}
export type Category = 'mechanics' | 'energy' | 'waves' | 'light' | 'electricity' | 'fluids' | 'space' | 'draw' | 'objects';
```

## 3. Scene and lesson data (zod schemas in `lessons/schema.ts`)
```ts
SceneJSON = {
  version: 1, id, title,
  world: { g: number, gName: string, air: boolean, timeScale: number },
  things: SerializedThing[],       // { id, type, name, x, y, angle, vx, vy, frozen, hover, hidden, locked, data }
  strokes: Stroke[],               // chalk annotations { id, points: Vec[], color, width, kind: 'chalk'|'arrow', persist }
  caption?: { title: string, text: string },
  layout: 'full' | 'board' | 'side' | 'teacher' | 'vertical',
  background: { mode: 'camera' | 'blur' | 'replace' | 'remove' | 'theme', image?: string },
  board?: { image: string, fit: 'contain' | 'cover' },   // imported slide / PDF page (data URL or IndexedDB key)
  notes: string,                   // speaker notes (never recorded)
  steps: Step[],                   // spec 05 §3
  cards: PredictCard[],            // spec 04 §8
  tools: { trails: boolean, strobe: boolean, vectors: boolean, accel: boolean, fbd: boolean, graphs: GraphSpec[], grid: boolean }
}
LessonJSON = { version: 1, id, title, subject: 'physics', tags: string[], scenes: SceneJSON[], createdAt, updatedAt }
```
- `.livelab` file = LessonJSON with board images embedded as data URLs.
- Share link = `student.html#lesson=<lz-string(LessonJSON without large images)>` (spec 08 §3).

## 4. Frame loop (`app/App.ts`)
```
requestAnimationFrame(now):
  realDt = clamp(now - last, 0, 50ms)
  inputs.poll(now)                      // camera detection (when a new video frame exists), sources
  gestures.update(now)                  // state machines, hold timers → events
  interaction.update(now)               // tools apply (grab constraints, drawing previews…)
  clock.advance(realDt)                 // accumulates realDt × timeScale unless paused
  while clock.consumeStep():            // fixed 1/60 s sim steps, max 4 per frame
      equipment.stepAll(1/60)           // custom sims (waves, optics are static, gas, orbit…)
      physics.step()                    // forces → Matter Engine.update(16.667)
      teaching.sample()                 // trails, graphs, replay buffer, stopwatch, gates
  audio.update(realDt)
  renderer.render(stageCanvas, view)    // recorded layers
  overlay.render()                      // cursor overlay above HTML (not recorded)
  recorder.onFrame(outputCanvas)        // compositor draws stage + camera into output canvas at output res
```

## 5. Render pipeline (`render/renderer.ts`)
Layers, back to front, each a function `(g, rc) => void` in `render/layers/`:
1. `background`: camera (mirrored, cover-fit) / segmentation result / theme background
2. `board`: imported slide image
3. `grid`: 1 m grid + axes/origin when enabled
4. `fields`: wave tank heatmap, magnetic/electric field lines
5. `things`: equipment draw functions (registry order: static → dynamic)
6. `motion`: trails, strobe ghosts
7. `vectors`: velocity, acceleration, FBD arrows
8. `strokes`: chalk, arrows, laser trail
9. `measure`: ruler, protractor, speed gates, stopwatch
10. `widgets`: graphs, energy bars, readouts, inspect cards
11. `hud`: floor strip, g/air badges, scale bar, captions, predict cards, paused/slow-mo/replay badges, gesture-lock icon, live votes
12. `menu`: radial equip menu
13. `cursors`: hand cursors, hold/dwell progress rings, drawing previews

`RenderCtx` carries: theme tokens, view, now, selected id, settings (bigText, palette), recording flag.

## 6. View and compositor
- `View` = stage→target affine transform (scale + translate, optional zoom/pan for the spotlight). The window view letterboxes the 16:9 stage. HTML overlays sit around and over it.
- `Compositor` builds the **output frame** for recording/live at the output resolution (1280×720, 1920×1080, or 1080×1920 vertical) according to the layout (spec 07 §1). The stage canvas is rendered at output resolution directly (not upscaled) by giving the renderer the output view.

## 7. Input pipeline
```
Sources ──HandFrame[]──▶ GestureRecognizer ──GestureEvent──▶ InteractionController ──▶ active Tool
(camera, mouse, fake,      (pose classify, pinch hysteresis,      (HTML click-through,        (Grab, Draw,
 phone, keyboard, voice)    hold timers, two-hand pairing,         menu routing, lock,         Eraser, Measure…)
                            cooldowns, gesture lock)               command dispatch)
```
- `HandFrame = { id, source: 'camera'|'mouse'|'fake'|'touch', cursor: Vec (stage coords), pinchRatio, landmarks?: Vec3[] (stage coords), pose?: PoseScores, handedness?, confidence }`
- Mouse produces frames with `pinchRatio = 0` while the button is down and `1` otherwise, so the same recognizer works.
- `GestureEvent` union: `press|move|release|tap|hold|dwell|poseHold(pose)|poseSwipe(pose, dir)|palmSwipe(path)|flick(vec)|twoHandStart|twoHandUpdate|twoHandEnd|lockToggled|command(name,args)`.

## 8. State and events
- `store.ts`: signals for UI-relevant state (selected id, tool, settings, recorder state, lesson/scene index, clock state).
- `events.ts`: typed EventBus. Key events: `thing:add|remove|change`, `scene:load|change`, `step:advance`, `release`, `clock:pause|resume|speed`, `record:*`, `card:show|reveal`, `gesture:*`. `record/eventLog.ts` subscribes to build chapters.

## 9. Undo (`lessons/history.ts`)
Snapshot-based: before a mutating command, push `serializeScene()`. Coalesce continuous operations (drag, slider scrub) into one entry on release. 100 entries max. Undo/redo restore snapshots via `deserializeScene()` and keep the selection when the id still exists.

## 10. Test API (`testApi.ts`, only when `import.meta.env.DEV || import.meta.env.MODE === 'test'`)
```ts
window.__livelab = {
  injectHands(frames: FakeHandSpec[][]), // queue frames for FakeHandSource (see spec 02 §7)
  runCommand(text), loadScene(json), getScene(), getState(),
  step(n), setTimeScale(s), pause(), resume(),
  select(id), tool(name), startRecording(opts), stopRecording()
}
```
