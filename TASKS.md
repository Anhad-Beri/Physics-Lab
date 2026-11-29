# TASKS: LiveLab build list

Rules (from CLAUDE.md): do the **first unchecked task**, verify, check it off, log it in PROGRESS.md, commit, then **continue immediately with the next one**. Headings are just for organization. **Do not stop between sections.** `[~]` = needs a human (logged in HUMAN_TODO.md). The work is finished when nothing below is `[ ]`.

Spec shorthand: `S01` = `docs/specs/01-physics-and-equipment.md`, etc. `ARCH` = `docs/ARCHITECTURE.md`. `PROTO` = `docs/prototype/index.html`.

## Foundation
- [x] T001 Scaffold Vite + TS strict + Preact + @preact/signals, ESLint/Prettier, Vitest (unit + physics configs), Playwright (Chromium fake-media flags), all npm scripts from CLAUDE.md, multi-page inputs (index/phone/student). Spec: ARCH §1, S10 §1. Done when: `npm run check` and `npm run build` pass on a hello-world app and `npm run e2e` runs a trivial passing test.
- [x] T002 Repo hygiene: .gitignore, `docs/DECISIONS.md`, `.editorconfig`, conventional commit convention noted in README stub. Done when: committed and `git log` shows T001/T002.
- [x] T003 `scripts/fetch-models.mjs`: download hand_landmarker.task, blaze_face_short_range.tflite, selfie_segmenter.tflite into `public/models/`, copy the tasks-vision wasm into `public/wasm/`, idempotent, checksum log; `npm run models`; a `postinstall` hint if missing. If the network is unavailable, mark `[~]` with instructions. Done when: the models load from local paths in dev.
- [x] T004 Core modules: types, typed EventBus, signals store, ids, vec math, units (px↔m, m/s conversions, g→engine). Spec: ARCH §2, §8, S01 §1. Done when: unit tests for units/math/events pass.
- [x] T005 Clock: fixed 1/60 s sim step accumulator, timeScale, pause, frameStep, max 4 steps/frame, manual tick mode for tests. Spec: ARCH §4, S04 §1. Done when: tests show identical step counts at timeScale 1 vs 0.25 over equal sim time.
- [x] T006 View/stage system: 1600×900 logical stage, letterboxed window view, output view for arbitrary sizes, stage↔window↔video coordinate transforms, resize handling. Spec: ARCH §6, S01 §1. Done when: transform round-trip tests pass; a resize keeps physics unchanged.
- [x] T007 Physics world wrapper (Matter 0.19): engine setup, ground/walls/ceiling at stage bounds, gravity in m/s², step driven by Clock, contact tracking hooks, body↔thing mapping. Spec: S01 §1. Done when: free-fall validation tests (equal landing + t = √(2h/g)) pass headless.
- [x] T008 Custom Coulomb surface friction (static + kinetic, at contact points, rolling) for all static surfaces. Spec: S01 §2. Done when: incline kinetic, incline static, rolling disc and no-stick validation tests pass.
- [x] T009 Air drag (custom quadratic), speed cap, off-stage rescue with toast event. Spec: S01 §1, §3. Done when: feather terminal speed + heavy ball tests pass.
- [x] T010 Equipment registry + `EquipmentDef` base helpers + materials table + serialize/deserialize contract + default hitTest. Spec: ARCH §2, S01 §4. Done when: a dummy type registers and round-trips.
- [x] T011 Simple objects (ball, box, feather, bowling ball, emoji extras, custom block): create/draw/props/readout, hover (equipped) + frozen + launchV + Release. Port visuals from PROTO. Spec: S01 §5.1. Done when: unit tests for props/readouts; renders correctly in a dev scene.
- [x] T012 Ramp, wall, platform (static, μ via custom friction, angle prop, ramp readout). Spec: S01 §5.2. Done when: the ramp readout matches the formula; validation still green.
- [x] T013 Pendulum (rigid constraint) and spring (Hooke force, mass-dependent period). Spec: S01 §5.3. Done when: pendulum period, spring period and spring equilibrium tests pass.
- [x] T014 Renderer layer pipeline + dark-lab theme + layers: background (theme), grid, things, vectors (velocity), hud (floor strip, g/air badges, scale bar, caption card, state badges), readout for the selection. Spec: ARCH §5, S07 §3, §5. Done when: a visual snapshot of a demo scene is stored and stable.
- [x] T015 App frame loop wiring (input → gestures → interaction → clock steps → physics → teaching samples → render → overlay → recorder hook), manual tick mode, try/catch isolation per layer/equipment. Spec: ARCH §4, S09 §6. Done when: the app runs at 60 fps with 30 objects in dev; tick mode works in tests.
- [x] T016 Input core: MouseSource (+touch), KeyboardSource, GestureRecognizer pinch flow (press/move/release/tap/hold), InteractionController routing, GrabTool (constraint grab/throw, static move, anchor move, hover wake-up), selection. Spec: S02 §1, §4.3, §5. Done when: unit tests for tap/hold/drag; mouse can grab and throw in e2e.
- [x] T017 CameraHandSource: MediaPipe HandLandmarker (local models, GPU→CPU), mirrored mapping to stage coords, hand slot matching, 250 ms grace, EMA smoothing, cursor computation, overlay canvas cursors (ring, pinch fill, hold progress). Spec: S02 §1–2, S07 §4. Done when: works in dev with a webcam (manual) and with the fake camera in e2e without errors.
- [x] T018 Hand features + pose classifier (pinch, point, palm, fist, thumbsUp, peace, callMe, palm-facing) + `tests/fixtures/hands.ts` synthHand generator + FakeHandSource (+ helpers). Spec: S02 §2, §3, §7. Done when: classification tests pass for both hands, ±25° rotation, 3% noise.
- [x] T019 Preact UI shell: top toolbar (initial buttons), right properties panel (PropDef-driven steppers/selects/toggles), toasts, start screen (camera / mouse), command bar, `.hand-hover` click-through styling. Spec: S07 §6. Done when: the panel edits mass and the readout updates; keyboard reachable.
- [x] T020 Radial equip menu: categories ring + items ring + Quick slot + Experiments ring, hold to open, slide-release choose, dwell 900 ms, pinch item, ✕ close, HTML click-through by pinch. Spec: S01 §8, S02 §4.3/§4.6, S07 §6. Done when: e2e via mouse and fake hands spawns a box from the menu.
- [x] T021 Command parser as a pure `parse()` + executor: port PROTO `runCommand` (synonyms from the registry, counts, units, gravity, air, vectors, presets, unknown → custom block), free-spot placement. Spec: S05 §10. Done when: ≥ 60 phrase unit tests pass.
- [x] T022 Scene schema (zod) + loadScene/serializeScene + the 10 experiment presets from PROTO rebuilt as SceneJSON (free fall, feather vs ball, bounce, ramp, pendulums, collision, springs, moon, sound, circuit placeholder → simple circuit via T104 later), with captions and Release flow. Spec: ARCH §3, S05 §1. Done when: each preset loads/runs 3 s with no NaN; free-fall and collision presets pass their validation assertions.
- [x] T023 Audio: shared mic manager (one stream for rings, captions, recording), sound rings (loudness/pitch, prototype logic), FaceDetector mouth source (lazy), oscilloscope widget. Spec: S01 §5.6. Done when: unit tests for level/pitch math; e2e with fake mic shows rings without errors.
- [x] T024 `window.__livelab` test API + e2e smoke (start, equip, throw, presets) + physics validation suite skeleton covering everything built so far (momentum elastic/inelastic included). Spec: ARCH §10, S10. Done when: `npm run check && npm run e2e` green.
- [x] T025 Settings store (zod, versioned, persisted) + Settings dialog with tabs (Hands, Display, Physics, Recording, Voice, Live, Integrations, Performance) wired to the features that exist; later tasks add their own settings here. Spec: S09 §1. Done when: settings persist across reload (e2e).

## Reliability: never lose a take
- [x] T026 Gesture lock (palm to camera, stationary, 1000 ms, 1.2 s cooldown), 🔒 HUD badge, `L` key, blocks all other gesture events. Spec: S02 §4.1. Done when: fixture tests for lock/unlock and blocking pass.
- [x] T027 Undo/redo (snapshot history, coalescing, 100 entries) for every mutation (add, delete, move, props, draw, world settings), `Z`/`Shift+Z`, toolbar ↶ ↷. Spec: ARCH §9. Done when: unit tests cover each mutation type; e2e undo after delete restores the object.
- [x] T028 Reset scene (`R`) + Edit/Present mode with `scene.initial`. Spec: S05 §1–2. Done when: after throwing objects, reset restores the exact initial positions.
- [x] T029 Time controls: pause/resume (`P`), slow-mo cycle (`S`), frame step (`.`), HUD badges, toolbar controls. Spec: S04 §1. Done when: tests confirm sim-time scaling and frame step.
- [x] T030 Complete keyboard map + presentation clicker mapping + cheat-sheet dialog (`?`/`H`, gestures with icons + keys). Spec: S02 §6, S09 §8. Done when: every key in the map triggers its action (unit/e2e table test).
- [x] T031 Performance mode (auto/on/off rules, detection fps, DPR, caps) + measure detection cost and move hand tracking to a Web Worker if > 8 ms (record the decision). Spec: S09 §4. Done when: auto mode toggles under simulated load in a test.
- [x] T032 Preflight dialog: framing preview + guide, light check (luma), hand-tracking confidence, mic meter, storage estimate, output preset/layout/captions/countdown choices, don't-show-again. Spec: S09 §3. Done when: e2e opens preflight with fake media and shows all checks.
- [x] T033 Recorder state machine: preflight → countdown (0/3/5 s) → recording ⇄ paused → finalizing → review; toolbar timer + red border (HTML only); `F9`/`Ctrl+R`; auto Present mode. Spec: S06 §1. Done when: unit tests for transitions and paused-time exclusion.
- [x] T034 WebCodecs MP4 pipeline (VideoEncoder H.264 with 1 s keyframes, AudioEncoder AAC/Opus from the shared mic, mp4-muxer fragmented), compositor output canvas at the preset size, MediaRecorder WebM fallback. Spec: S06 §2–3. Done when: e2e records 5 s and mp4box.js parses video + audio tracks.
- [x] T035 Crash safety: persist fragments + encoded chunks to IndexedDB every ~2 s, recovery dialog on startup, storage persist request, low-space warnings. Spec: S06 §4. Done when: the e2e reload-mid-recording test recovers a valid MP4.
- [x] T036 Review dialog: player, duration/size, Download MP4, Re-record (confirm), Back. Spec: S06 §1. Done when: e2e downloads a file.
- [x] T037 Error recovery + diagnostics: camera/mic denied/unplugged, model load retry, tracking loss mid-grab, WebCodecs missing, beforeunload guard, log ring buffer, "Copy diagnostics". Spec: S09 §6. Done when: e2e with camera permission denied falls back to mouse mode with a toast.
- [x] T038 Onboarding (6 interactive steps incl. palm-facing calibration; mouse-only variant; re-open from Help). Spec: S09 §2. Done when: e2e completes onboarding with fake hands and with the mouse.
- [x] T039 PWA/offline: vite-plugin-pwa, manifest + generated icons, cache app shell + wasm + models (versioned), "Offline ready" toast. Spec: S09 §5. Done when: the build produces a service worker; e2e offline reload loads the app.
- [x] T040 E2E for recording flows (S10 §3 items 7–8, pause/resume duration) and a keyboard-only flow (item 12). Done when: green.

## Drawing
- [x] T041 Stroke capture (press/move/release, min point spacing) + Chaikin + RDP + live preview. Spec: S03 §1. Done when: unit tests for smoothing/simplification.
- [x] T042 Draw toolbar (HTML) + tool switching (keys D/C/X/M, Escape → grab), equip-menu Draw category, cursor tool icon. Spec: S03 §2, S02 §5. Done when: e2e switches tools via toolbar and keys.
- [x] T043 Chalk annotations: colours, thickness, textured/clean style per theme, stay/fade, clear chalk, undoable, serialized in scenes. Spec: S03 §3. Done when: e2e draws chalk, reloads the scene, the stroke persists; clear removes it.
- [x] T044 Laser pointer (tool + point-pose integration hook; fading trail; never stored). Spec: S03 §4. Done when: the trail renders and expires (unit test on the buffer).
- [x] T045 Arrow tool (straight snap / curved arrow). Spec: S03 §3. Done when: straightness tests pass.
- [x] T046 Freehand solid track (static chain + joint circles, μ prop, make-dynamic option). Spec: S03 §5. Done when: e2e/physics test: a ball rolls down a drawn slope and oscillates in a drawn U.
- [x] T047 Closed shape → dynamic object (poly-decomp, area-based mass, sanity checks, hover spawn). Spec: S03 §6. Done when: a drawn blob falls and collides correctly; self-intersecting shapes are refused.
- [x] T048 Shape recognizer (line/circle/rectangle/triangle/U) + conversions + "Undo snap" chip + auto-snap setting. Spec: S03 §7. Done when: synthetic stroke accuracy tests (≥ 95% / ≥ 90%) pass.
- [x] T049 Container (open U) + "Fill with…" balls (water particles hook wired in T112). Spec: S03 §8. Done when: filling spawns balls that stay inside.
- [x] T050 Rope solver (inextensible, slack-able, tension readout) + rod + Attach tool (rope/rod/spring between things or fixed points). Spec: S01 §5.3, S03 §9. Done when: a rope holds a hanging mass at its length (±1%) and goes slack when pushed.
- [x] T051 Eraser tool (strokes + things + particles, one undo per sweep, dust puff). Spec: S03 §11. Done when: e2e erases a stroke and a box; undo restores both.

## Teaching tools
- [x] T052 Replay ring buffer (10 s, 60 Hz, bounded memory). Spec: S04 §2. Done when: the memory bound test passes; samples are correct.
- [x] T053 Instant replay (`Q`, button; last N s at 0.25×, badge, trails from the buffer, return/auto-resume). Spec: S04 §2. Done when: e2e triggers replay and the live state is unchanged after it.
- [x] T054 Replay scrubber + "Resume from here" (state restore, undoable). Spec: S04 §2. Done when: resuming from 2 s ago restores positions within 1 px.
- [x] T055 Motion trails (per object / all, `T`). Spec: S04 §3. Done when: renders; settings respected.
- [x] T056 Strobe / multi-exposure with time labels. Spec: S04 §3. Done when: ghost spacing grows for free fall (test on ghost positions).
- [x] T057 Acceleration vectors, components, arrow labels. Spec: S04 §4. Done when: the free-fall acceleration arrow reads g ± 3%.
- [x] T058 Free-body diagrams (gravity, normal, friction, tension, spring, buoyancy/air/thruster hooks, net force). Spec: S04 §5. Done when: ramp-at-rest and hanging-pendulum FBD tests pass.
- [x] T059 Graph widgets (x/y/v/a/E/θ–t, pinned/docked, autoscale, 10 s window, G key, panel button, command). Spec: S04 §6. Done when: free-fall v–t slope = g ± 3%.
- [x] T060 Energy bars (KE, PEg, PEs, thermal, total). Spec: S04 §7. Done when: pendulum total energy is conserved within 3% over 10 s.
- [x] T061 Ruler + protractor (snapping, persistent, movable). Spec: S04 §9. Done when: unit tests for measurement math; e2e places a ruler.
- [x] T062 Stopwatch (manual + auto start on Release / stop on collision, laps, `W`). Spec: S04 §9. Done when: auto-timed 5 m drop ≈ √(2h/g) ± 2%.
- [x] T063 Speed gates (single speed, two-gate Δt and average). Spec: S04 §9. Done when: the gate speed for a free-fall crossing matches √(2gh) ± 3%.
- [x] T064 Grid/axes with draggable origin; readouts relative to the origin. Spec: S04 §9. Done when: renders; position readouts change with the origin.
- [x] T065 Predict-then-reveal cards (create via dialog/command/scene, pause + dim, reveal via thumbs/Space/click, answer highlight, vote-tally hook). Spec: S04 §8. Done when: e2e creates a card with `ask …`, reveals it, and the sim resumes.
- [x] T066 Inspect cards (point-hold hook + Alt-hover) + precision settings (sig figs, unit style, formulas) + "simulated"/"scaled" footnotes. Spec: S04 §10–11. Done when: changing sig figs updates readouts (unit test).

## Lessons and prep
- [x] T067 Serializer coverage for every existing type + schema versioning/migrations + round-trip test over the whole registry (new types must join this test). Spec: S05 §1. Done when: the round-trip test passes for all types.
- [x] T068 IndexedDB lesson store + autosave (10 s, on change) + "Saved ✓" + Lesson library dialog (open/duplicate/delete). Spec: S05 §4. Done when: e2e reload restores the lesson.
- [x] T069 Lesson sidebar: scene list with thumbnails, add (blank/duplicate), reorder, rename, delete (undoable). Spec: S05 §1. Done when: e2e creates and reorders scenes.
- [x] T070 Scene navigation (keys, clicker, toolbar) with a 300 ms crossfade + `scene:change` events. Spec: S05 §1. Done when: e2e navigates across 3 scenes.
- [x] T071 Steps: model, actions, playback (steps before scenes), hidden-until-step, ghosted in Edit mode, step editor with Capture step + manual actions + reorder. Spec: S05 §3. Done when: e2e builds a 3-step scene and plays it back.
- [x] T072 Speaker notes (per scene/step) + notes panel + teleprompter strip (auto-scroll, mirror option); never recorded. Spec: S05 §5. Done when: a visual test confirms notes are absent from the output canvas.
- [x] T073 `.livelab` import/export (embedded assets, gzip when available) + drag-and-drop import. Spec: S05 §4. Done when: the e2e round-trip is identical.
- [x] T074 PDF/image import (pdfjs-dist, one scene per page / board / side slides, fit + dim). Spec: S05 §6. Done when: importing a generated 3-page test PDF makes 3 scenes with boards.
- [x] T075 Rehearse mode (record disabled, practice timer, summary). Spec: S05 §7. Done when: e2e runs a rehearsal and shows the summary.

## Gestures
- [x] T076 Pose-hold state machine: stability window (≥ 80% frames), hold timers × settings multiplier, cooldowns, priority order, per-gesture enable flags, hold progress rings with pose icons. Spec: S02 §4. Done when: the state machine unit tests pass.
- [x] T077 Fist hold → toggle pause. Done when: fixture test + e2e via fake hands.
- [x] T078 Thumbs-up hold → Release / Fire (launcher later) / Reveal card (context-aware). Done when: fixture tests per context.
- [x] T079 Peace hold → next step/scene; peace swipe left → previous. Done when: fixture tests.
- [x] T080 Call-me hold → instant replay. Done when: fixture test.
- [x] T081 Point hold on a thing → inspect; point moving → laser (setting). Done when: fixture tests.
- [x] T082 Palm swipe → eraser sweep along the palm path. Done when: a fixture swipe erases a stroke.
- [x] T083 Flick → push impulse (setting, off by default). Done when: a fixture flick moves a ball in the flick direction.
- [x] T084 Two-hand on a thing: stretch/rotate/resize per type via `EquipmentDef.twoHand` (ramp, wall, track, box, ball, pendulum, spring, lens, mirror, magnet) with a live "×1.4 · 35°" label. Spec: S02 §5. Done when: e2e rotates a ramp by 20° ± 3°.
- [x] T085 Two-hand on empty space → zoom/pan spotlight (also `+`/`-`/`0`), applied to the output. Spec: S07 §2. Done when: the output canvas shows the zoomed view (visual test).
- [ ] T086 Gesture cross-confusion suite (every scripted gesture fires once, no others) + Hands settings tab complete (sensitivity, holds, enables, smoothing incl. One-Euro). Spec: S02 §7, S09 §1. Done when: the confusion test passes.
- [ ] T087 E2E gestures flow (S10 §3 item 5). Done when: green.

## Presentation
- [ ] T088 Compositor + layouts (full, board, side, teacher, vertical) with 400 ms transitions, the `B` blank key, a layout menu/command/step action; the preview matches the output. Spec: S07 §1. Done when: visual snapshots for each layout.
- [ ] T089 Segmentation backgrounds (camera, blur, replace, remove) with feathering + temporal smoothing; teacher bubble cutout in board layout. Spec: S07 §2. Done when: e2e with the fake camera renders each mode without errors; performance mode reduces cost.
- [ ] T090 Themes: chalkboard (procedural texture, textured chalk), whiteboard, high contrast + big text + colour-blind palette, HTML CSS variables synced. Spec: S07 §3. Done when: visual snapshots per theme.
- [ ] T091 Cursor styles (ring, dot, glow hand, hidden) + show-in-recording toggle. Spec: S07 §4. Done when: the toggle removes cursors from the output (visual test).
- [ ] T092 Mirror toggle, lighting boost (manual + auto from luma), left-handed mode. Spec: S07 §2, S09 §1. Done when: settings apply to preview and output.
- [ ] T093 Auto-framing (face box → damped crop) for the teacher/side/vertical layouts. Spec: S07 §2. Done when: a unit test of the crop smoother; works with the fake camera.
- [ ] T094 Visual polish for objects and UI: shadows, spawn pop, selection pulse, erase dust, menu animation, reduced-motion support. Spec: S07 §7, S09 §7. Done when: visual snapshots updated; reduced-motion test.
- [ ] T095 Output window popup (`?output=1`) for OBS capture + in-app OBS/Zoom guide dialog. Spec: S08 §1. Done when: e2e opens the output window and it shows frames.

## Equipment
- [ ] T096 Materials UI (rubber/wood/steel/ice/foam/plastic) + size prop for objects + `material <name>` command. Spec: S01 §4, §5.1. Done when: the ice vs rubber slide test differs as expected.
- [ ] T097 Rope and rod as standalone menu items + slack rendering + tension readout. Spec: S01 §5.3. Done when: in the menu, serialized, tested.
- [ ] T098 Pulley / Atwood machine (custom L1+L2 constraint, wheel rotation, readouts). Spec: S01 §5.4. Done when: the Atwood validation test passes.
- [ ] T099 Seesaw/lever (pinned plank, torque readout, balance hint). Spec: S01 §5.4. Done when: the lever balance test passes.
- [ ] T100 Projectile launcher (angle/speed/mass props, trajectory preview, fire via tap/👍/button/Space, readouts R/H/t). Spec: S01 §5.4. Done when: the projectile range validation test passes.
- [ ] T101 Cart + thruster (constant force) with F = ma readout (measured vs predicted). Spec: S01 §5.4. Done when: measured a within 5% of F/m.
- [ ] T102 Motor wheel (torque/target ω) + conveyor belt (moving surface friction). Spec: S01 §5.4. Done when: a box on the conveyor reaches belt speed within 10%.
- [ ] T103 Circuit model + MNA solver (union-find nodes, sources, meters, switches, short-circuit detection, singular handling). Spec: S01 §6. Done when: series/parallel/bridge/short tests pass (1e-6).
- [ ] T104 Circuit board UI: grid area, place/drag components, wire by pinch-drag with terminal snapping, tap switch, meters, current animation (conventional/electron toggle), bulb glow/blow + replace, props (V, R, P_max), readouts; the "simple circuit" preset now uses the board. Spec: S01 §5.5, §6. Done when: S10 §3 item 9 e2e passes.
- [ ] T105 Magnets: dipole field lines, compass grid, magnet–magnet force (scaled, labelled), rotate via two-hand. Spec: S01 §5.5. Done when: field-line generation unit test (lines start at N, end at S); renders.
- [ ] T106 Electric charges: Coulomb forces (scaled), field lines (RK4), equipotential toggle. Spec: S01 §5.5. Done when: the Coulomb 1/r² test passes.
- [ ] T107 Wave tank (FDTD grid, sponge boundaries, sources, barrier pen, single/double slit + two-source templates, heatmap rendering). Spec: S01 §5.6, S03 §10. Done when: the measured-λ test passes; performance mode reduces the grid.
- [ ] T108 Standing-wave string (1D wave equation, driver, harmonics readout, resonance badge). Spec: S01 §5.6. Done when: the resonance test passes.
- [ ] T109 Slinky (longitudinal chain) + Doppler moving source (observers, f′, shock cone). Spec: S01 §5.6. Done when: Doppler f′ formula unit test passes; both render.
- [ ] T110 Speaker tone item (frequency, audible toggle with a volume cap) linked to the sound-ring visual. Spec: S01 §5.6. Done when: ring spacing changes with frequency (unit test).
- [ ] T111 Optics: ray tracer + ray box, point source, flat/curved mirrors, thin lenses, glass block, prism (Snell, TIR, dispersion), mirror pen, object arrow + image formation readouts. Spec: S01 §5.7, §7, S03 §10. Done when: the thin-lens convergence + mirror angle tests pass.
- [ ] T112 Water tank (buoyancy via clipped submerged area, water drag, fluid presets) + water particles (container fill). Spec: S01 §5.8. Done when: the buoyancy validation test passes.
- [ ] T113 Gas box (custom particle sim with spatial hash, temperature, piston, pressure, histogram). Spec: S01 §5.8. Done when: pressure rises when volume halves (≈ 2× ± 15%).
- [ ] T114 Orbit sandbox (central gravity, launch by drag, trails, readouts, auto g = 0). Spec: S01 §5.9. Done when: the circular-orbit validation test passes.

## Voice, remote, templates, publishing
- [ ] T115 Voice commands (Web Speech, toggle, wake word option, number-word normalization, extra voice commands, chip). Spec: S05 §9. Done when: normalization/mapping unit tests pass (speech mocked); hidden when unsupported.
- [ ] T116 Phone remote (PeerJS, QR, key check, phone.html UI with notes, protocol, reconnect, 📱 indicator). Spec: S08 §2. Done when: e2e with two pages (or a mocked transport) sends Next and Release.
- [ ] T117 The 10 lesson templates (scenes, steps, captions, teacher notes, predict cards) using all equipment + a "New from template" flow. Spec: S05 §8. Done when: every template passes the load-and-run test.
- [ ] T118 Event log + auto chapters (YouTube text + WebVTT). Spec: S06 §5. Done when: chapter unit tests pass.
- [ ] T119 Live captions (Web Speech) → cues → SRT/VTT + burned-in captions option. Spec: S06 §5. Done when: SRT/VTT formatting tests pass (speech mocked).
- [ ] T120 Trim editor (filmstrip, in/out, keyframe-snapped re-mux from stored chunks, shift captions/chapters, cut-beginning quick action). Spec: S06 §6. Done when: the e2e trim to ≈ 4 s produces a valid MP4.
- [ ] T121 Output presets (720p/1080p/vertical) chosen in preflight, with the vertical layout's action-region crop. Spec: S06 §2, S07 §1. Done when: e2e records vertical and the MP4 is 1080×1920.
- [ ] T122 Thumbnail generator (candidate frames from events, title overlay, PNG export). Spec: S06 §7. Done when: produces a PNG of the right size.
- [ ] T123 Export dialog + ZIP bundle (mp4, srt, vtt, chapters, thumbnail, .livelab, student link). Spec: S06 §8. Done when: the e2e bundle contains every file.

## Live, students, integrations
(T128 YouTube upload and T130 desktop app were removed from this build; numbering gaps are intentional.)
- [ ] T124 Share link (lz-string) + student.html play mode (same engine/tools, no recording, touch support, scene list, cards with self-reveal) + open a .livelab file. Spec: S08 §3. Done when: S10 §3 item 10 (share part) passes.
- [ ] T125 Live class host/student (PeerJS, 15 Hz state, deltas, interpolation, join code/QR, student count). Spec: S08 §4. Done when: e2e with a mocked transport syncs positions.
- [ ] T126 Live votes on predict cards (student UI, aggregation, tallies on the card). Spec: S08 §4. Done when: the mocked e2e shows tallies.
- [ ] T127 Google Classroom share button (share URL, no API key). Spec: S08 §3. Done when: the button opens the correct share URL (test).
- [ ] T129 AI summary + quiz (user key in Settings, Messages API with the browser-access header, zod-validated JSON, Markdown/CSV/printable exports), fully mocked tests. Spec: S08 §5.
- [ ] T131 Equip menu and command final audit: every registry item is in the right category ring, has synonyms, props, readouts, a serializer and an icon; command-bar autocomplete from the registry + recent commands. Spec: S01 §8, S05 §10. Done when: an audit test iterates the registry and checks all fields.

## Finish
- [ ] T132 Accessibility pass (keyboard-only, focus traps, ARIA, live region, contrast, reduced motion). Spec: S09 §7. Done when: an axe-core e2e check on the main screens shows no serious violations.
- [ ] T133 Performance pass + perf tests (S10 §4), profile and fix hotspots, worker decision revisited. Done when: perf tests pass and numbers are logged in PROGRESS.md.
- [ ] T134 Visual consistency pass (design tokens, icons, spacing) + refresh all visual snapshots deliberately. Spec: S07 §6–7. Done when: snapshots are updated and reviewed (describe the changes in PROGRESS).
- [ ] T135 Documentation: README (what it is, install, run, deploy to Netlify, feature tour), `docs/USER_GUIDE.md` for teachers (quick start, gestures cheat sheet, recording, lessons, live), CONTRIBUTING (adding equipment), refresh ARCHITECTURE to match reality. Done when: the docs exist and are accurate.
- [ ] T136 Full regression: fix every "Known issue" in PROGRESS.md, un-skip tests, `npm run check && npm run e2e && npm run build` green, zero console errors across all E2E flows (S10 §3 items 1–12). Done when: all green.
- [ ] T137 Demo content: a "Welcome to LiveLab" lesson auto-loaded on first run (showcases equip, draw, graphs, replay, predict card), `docs/DEMO.md` (a 2-minute demo script for the portfolio video), and a "Final summary" section in PROGRESS.md (what was built, test counts, known limitations, HUMAN_TODO highlights). Done when: written and committed.
