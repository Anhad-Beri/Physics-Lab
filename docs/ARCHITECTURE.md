# LiveLab architecture

## 1. Folder structure (as built)
```
livelab/
├─ index.html  phone.html  student.html     # three Vite entry pages
├─ netlify.toml                             # deploy config (build + cache headers)
├─ scripts/fetch-models.mjs                 # MediaPipe models → public/models, wasm → public/wasm
├─ scripts/templates.mjs                    # regenerates lesson templates
├─ public/  icons/  models/  wasm/          # models + wasm are git-ignored, fetched by `npm run models`
├─ src/
│  ├─ main.tsx              # teacher entry → app/boot.tsx
│  ├─ testApi.ts            # window.__livelab (dev/test builds only)
│  ├─ app/                  # App.ts (frame loop, hooks, commands) + one *Setup.ts per feature (see §4a)
│  ├─ core/                 # types, events (typed bus), store (signals), clock, units, math, ids,
│  │                        # settings (zod), format, perfMonitor, diagnostics
│  ├─ sim/lab.ts            # Lab: things + PhysicsWorld + equipment step/serialize (runs headless)
│  ├─ physics/              # world.ts (Matter wrapper, speed cap, rescue), contacts.ts,
│  │                        # forces/{surfaceFriction, air, impacts}, buoyancy, fields, gas,
│  │                        # waveGrid (FDTD), velocity
│  ├─ equipment/            # registry.ts, base.ts, materials.ts, readouts + one module per type (52 types)
│  ├─ circuit/              # model, MNA solver, board, drawing (used by equipment/circuitBoard.ts)
│  ├─ optics/trace.ts       # ray tracing (used by equipment/optics*.ts)
│  ├─ input/                # gestureRecognizer, handPose, oneEuro, interaction, gestureSettings
│  │  ├─ sources/           # CameraHandSource, MouseSource (mouse + touch), KeyboardSource, FakeHandSource
│  │  ├─ tools/             # GrabTool, StrokeTool; other tools (eraser, measure, attach, inspect…) are
│  │  │                     # interceptors registered by their app/*Setup.ts
│  │  └─ stages/            # input pipeline stages
│  ├─ vision/               # MediaPipe asset loading, face detector, selfie segmenter
│  ├─ voice/                # Web Speech source + phrase normalisation (wake word)
│  ├─ media/                # camera + shared microphone streams
│  ├─ audio/                # analysis, sound rings, tone generator
│  ├─ drawing/              # chalk, smoothing, shape recognizer + conversion, arrows, laser, strokes
│  ├─ teaching/             # trails, strobe, replay buffer + replayer, graphs, energy bars, FBD, gates,
│  │                        # stopwatch, measure, predict cards, kinematics
│  ├─ commands/             # parser.ts (text → Command[]), execute.ts
│  ├─ lessons/              # schema (zod), lessonStore (IndexedDB via idb), history (undo), steps,
│  │                        # sceneIO, presets (experiments), templates/, livelabFile, importMedia (PDF)
│  ├─ render/               # renderer (layers), layers/core.ts, view, layouts, draw helpers, themes,
│  │                        # cursor, segmentation, lighting, autoframe, board texture
│  ├─ recording/            # recorder (state machine), encoderMp4 (WebCodecs + mp4-muxer), webmPipeline,
│  │                        # appPipeline, compositor, chunkStore (crash-safe), eventLog, chapters,
│  │                        # captions, liveCaptions, trim, thumbnail, exportBundle, preflightChecks
│  ├─ live/                 # peer (PeerJS), protocol, phone remote, liveState / liveHost / liveClient
│  │                        # (live class), votes, share (links, Classroom URL)
│  ├─ integrations/aiQuiz.ts  # optional AI summary + quiz (Anthropic SDK, the user's own key)
│  ├─ ui/                   # Preact components (toolbar, panels, dialogs), mount.tsx, focusTrap, CSS
│  ├─ phone/  student/      # entries for phone.html and student.html
│  └─ types/                # ambient declarations
└─ tests/
   ├─ unit/  physics/  gestures/  fixtures/
   └─ e2e/  (and e2e/visual/ snapshot specs)
```

## 2. Core types (abridged; the source of truth is `src/core/types.ts`)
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

## 3. Scene and lesson data (abridged; zod schemas in `src/lessons/schema.ts`)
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

## 4a. App and feature setup modules
`App` (`src/app/App.ts`) owns the clock, the `Lab`, the renderer and a few extension points. Features plug
in from `src/app/*Setup.ts`, each called once from `boot.tsx` (teacher-only features inside `teacher(...)`,
skipped in student mode):
- `app.hooks.{input, gestures, interaction, preStep, postStep, audio, frame, overlay, output}`: per-frame
  and per-step callbacks. Errors are caught and counted per hook, so one feature can't stop the loop.
- `app.commands.register({ name, label, keys?, run })`: every user action is a named command, so the
  toolbar, keyboard, command bar, voice, phone remote and tests all call the same code.
- `app.addLayer(layer)`: recorded stage drawing (§5). `app.bus`: typed events (`src/core/events.ts`).
- `app.escapeHandlers`: Esc closes the topmost thing. `app.toast(text, kind)`.
- UI state shown by Preact lives in signals exported by the setup module (e.g. `trimOpen`, `liveUi`);
  `src/ui/mount.tsx` mounts the components into the shell slots.

## 4b. Frame loop (`app/App.ts`)
```
requestAnimationFrame(now):
  realDt = clamp(now - last, 0, 50ms)
  inputs.poll(now)                      // camera detection (when a new video frame exists), sources
  gestures.update(now)                  // state machines, hold timers → events
  interaction.update(now)               // tools apply (grab constraints, drawing previews…)
  clock.advance(realDt)                 // accumulates realDt × timeScale unless paused
  while clock.consumeStep():            // fixed 1/60 s sim steps, max 4 per frame (MAX_STEPS_PER_FRAME)
      equipment.stepAll(1/60)           // custom sims (waves, optics are static, gas, orbit…)
      physics.step()                    // forces → Matter Engine.update(16.667)
      teaching.sample()                 // trails, graphs, replay buffer, stopwatch, gates
  audio.update(realDt)
  renderer.render(stageCanvas, view)    // recorded layers
  overlay.render()                      // cursor overlay above HTML (not recorded)
  recorder.onFrame(outputCanvas)        // compositor draws stage + camera into output canvas at output res
```

## 5. Render pipeline (`render/renderer.ts`)
The renderer clears the target and draws the registered layers in `order`. Each layer is
`{ name, order, enabled?(frame), draw(g, frame) }` and draws in stage coordinates (the `View` transform is
applied first). Layers as built, back to front:
`background` (theme gradient + grid lines; the camera is drawn by the layout compositor) · `board`
(imported slide) · `grid` · `floor` · `onboarding` · `things` (equipment `draw`, static before dynamic) ·
`trails` · `strobe` · `vectors` · `vectors2` (acceleration) · `fbd` · `sound` · `strokes` (chalk, arrows) ·
`measurePreview` · `readout` · `graphs` · `energyBars` · `stopwatch` · `hud` (badges, g/air, scale bar,
paused / slow-mo) · `liveCaptions` · `inspect` · `replay` · `crossfade` · `card` (predict cards, votes) ·
`twoHand` · `menu` (radial equip menu) · `strokePreview` · `eraser` · `laser` · `cursors`.

A layer that throws is skipped for that frame and counted (`renderer.errors`); it never stops the loop.
`Frame.rc` carries theme tokens, number formatting, big-text and palette flags, the selection and the
recording flag. Everything here is **recorded**; the HTML UI and the cursor overlay canvas are not.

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

## 10. Recording
`recorder.ts` is the state machine (idle → preflight → countdown → recording ⇄ paused → review). For each
output frame the compositor draws the stage (rendered at output resolution, not upscaled) plus the camera
according to the layout. `encoderMp4.ts` feeds WebCodecs H.264 + AAC into mp4-muxer (fragmented MP4), with
`webmPipeline.ts` (MediaRecorder) as the fallback. Chunks go to IndexedDB as they are produced
(`chunkStore.ts`), so a crash leaves a recoverable take. `eventLog.ts` records releases, scene changes,
reveals and KE samples for chapters, trim snapping and thumbnail suggestions.

## 11. Live and sharing
- Share links: `student.html#lesson=<lz-string(lesson without notes or large assets)>`, 8 KB limit, otherwise
  a `.livelab` download. Student mode boots the same app with teacher-only features off and its own
  IndexedDB database.
- Live class: the host (`liveHost.ts`) sends the full scene on change and 15 Hz pose deltas over PeerJS
  (a BroadcastChannel transport is used in tests); clients interpolate with a 140 ms delay and send votes
  back.
- Phone remote: a PeerJS data channel; the phone sends commands and receives notes and recorder state.

## 12. Test API (`testApi.ts`, only when `import.meta.env.DEV || import.meta.env.MODE === 'test'`)
`window.__livelab` exposes the app plus the helpers Playwright uses: `tick(dtMs, n)` / `step(n)` (manual
frames and physics steps), `pause` / `resume` / `setTimeScale`, `add(type, x, y, params)`, `things()` /
`thing(id)` / `getState()`, `select(id)`, `tool(name)`, `runText` / `runCommand`, `preset(id)`,
`loadScene` / `getScene` / `serializeScene`, `injectHands` / `playHands` (FakeHandSource frames),
`openMenu` / `menu()`, `stageToClient`, `startRecording` / `stopRecording` / `recorderState` /
`recordingBase64`, `card()`, `logs()`, `updateSettings`, `outputHash` / `outputPNG` / `outputPixel`.
