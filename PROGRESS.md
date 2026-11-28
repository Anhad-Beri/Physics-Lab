# PROGRESS

Running log kept by Claude Code. Newest entries at the bottom. A fresh session reads this to resume.

## Current position
- Next task: T027
- Known issues: none yet

## Log

- T001 · scaffolded Vite 8 + TS 6 strict + Preact, ESLint 10 flat, Vitest (unit+physics configs), Playwright fake-media; check/build/e2e green
- T002 · .editorconfig, docs/DECISIONS.md, README stub with commit convention; work happens on branch `build`
- T003 · scripts/fetch-models.mjs (idempotent, sha256 log, --check postinstall hint), src/vision/assets.ts local paths; e2e asserts models+wasm served
- T004 · core: types, typed EventBus, signals store, ids, vec math, units (NEWTON=1e-4 matter force/N derived)
- T005 · Clock: fixed 1/60 s accumulator, timeScale, pause, frameStep, max 4 steps/frame; tests show equal step counts at 1× vs 0.25×
- T006 · View: letterbox fit/cover/mapRegion, zoom spotlight, stage<->target round-trip tests
- T007 · PhysicsWorld (Matter 0.19 wrapper): bounds at stage edges, g→engine, force/post-step hooks, ContactTracker (surface + body contacts), speed cap, rescue; free-fall tests pass
- T008 · custom Coulomb friction (static hold/kinetic, rolling contact, N from measured a_n); fixed Matter frictionAir default, inertia ×4, polygon spin drain (see DECISIONS)
- T009 · AirDrag force model (K=4e-8, capped 0.9), speed cap, rescue incl. NaN shape recovery + thing:rescued event; feather terminal ≈1.05 m/s
- T010 · EquipmentDef in core/types, registry (synonym index), base helpers (freeze/setMass gotchas, serialize/applyBase, default hitTest), materials, headless Lab (EquipCtx, step, release, freeSpot); dummy round-trip test
- T011 · simple objects (ball, box, feather, bowling, 7 emoji extras, custom block): props mass/material/bounce/size/colour/freeze, motion readout, hover/frozen/launchV, spawn pop + floor shadow drawing
- T012 · ramp/wall/platform static surfaces (μ via custom friction, angle/flip/length props, twoHand stretch-rotate), ramp readout a=g(sinθ−μcosθ)/holds; ramp equipment accel validated
- T013 · pendulum (rigid constraint, movable anchor, length/mass/start angle) + spring (manual Hooke force k·Δx·1e-4/N, mass-dependent period); period/equilibrium tests pass
- T014 · Renderer (ordered isolated layers), Frame model, 4 themes + colour-blind palette + CSS vars, core layers (background, floor, things+selection pulse, velocity vectors, readout, HUD: g/air/Σp, scale bar, caption, badges); /?snapshot=demo visual baseline
- T015 · App frame loop (input→gestures→interaction→clock steps→audio→render→overlay→output hooks, each isolated), manual tick mode, Lab disables a thing after 3 step errors, boot + minimal __livelab; 30 objects: 60 fps, 0.7 ms/frame
- T016 · input core: HandFrame/GestureEvent types, MouseSource (touch, right-click hold, latched fast clicks), KeyboardSource + full keymap, GestureRecognizer pinch flow (tap/hold/drag/loss grace, stages hook), InteractionController (interceptors → tool → fallbacks), GrabTool (constraint/static/anchor/paused move, throw from cursor velocity), Commands registry
- T017 · CameraManager (shared stream), CameraHandSource (local HandLandmarker GPU→CPU, mirrored cover-fit mapping, greedy slot matching, EMA cursor/landmarks, pose+palm facing per frame), overlay cursors (ring/dot/glow, pinch fill, hold ring), recorded cursors layer, camera background; fake-camera e2e: ready, no errors, no remote requests. Real-webcam feel → HUMAN_TODO
- T018 · hand features + pose classifier (pinch hysteresis, point/palm/fist/thumbsUp/peace/callMe, palm facing w/ calibratable sign), synthHand generator (rotation, scale, handedness, facing, seeded noise), FakeHandSource, fixtures (pinchDrag/holdPose/swipe/twoHandStretch); every pose classifies for both hands, ±25°, 3% noise, 3 scales
- T019 · Preact UI shell: toolbar (command-bound buttons with shortcut tooltips, gravity select, toggles; missing commands disabled until built), PropDef-driven properties panel (steppers/list stepping, selects, toggles, swatches, live readout, draft-safe inputs), toasts (3.2 s, max 3), start screen (camera/mouse; skipped in test mode or ?mouse), command bar (/ focus, suggestions, recents) with App.runText fallback, App.setThingProp, .hand-hover style
- T020 · Radial equip menu (stage-drawn, recorded): quick inner ring + category ring, category item rings with paging/back, Experiments ring (registry, empty placeholder), hold-to-open with hand capture + slide-release choose, pinch/click items, ✕ close, hand-only 900 ms dwell with cursor progress ring, E/arrow/Enter/Esc keyboard; HTML click-through interceptor + .hand-hover; test API playHands/menu; e2e via mouse and fake hands
- T021 · pure parse() (clauses split on and/then/commas, counts incl. number words, units kg/g/V/Ω/°/m/cm/N/m/m/s, size/material words, gravity, toggles, graphs, slow-mo, actions, ask Q|A|*B, chalk/material/layout/theme, set-on-selection, presets from the experiment registry, unknown noun → custom block) + executor (free-spot placement per type, missing features toast); 125 phrase tests + executor tests; simple MAX_MASS 20 t
- T022 · zod Scene/Lesson schemas (steps, cards, strokes, tools, migrations hook), loadScene/serializeScene/applySceneToLab, 10 presets as SceneJSON builders with captions + Release flow (Experiments ring + parser names), per-object mu override, ideal dynamic–dynamic restitution (impacts.ts); tests: every preset 3 s no NaN, free fall √(2h/g), elastic collision Σp ±2 % & speeds ±5 %, round-trip for every registry type, preset e2e
- T023 · shared MicManager (acquire/release per consumer), audio analysis (RMS→level, interpolated dominant Hz 80–2000, ring interval, pitch hue), SoundRings model + recorded layer with 🔊 fallback, level/Hz readout and oscilloscope, lazy local FaceDetector mouth source (every 4th camera frame), 'sound' command (preset uses it); unit tests on synthetic sines; fake-mic e2e
- T024 · test API per ARCH §10 (injectHands, runCommand, getScene, tool, start/stopRecording, captured logs), e2e smoke flows 1–3 (mouse menu+throw, injected-hand menu+grab, all presets stepped 3 s), physics: elastic Σp/KE, inelastic common velocity, equal-mass swap, resting stack, projectile range; skeleton todos for pending equipment rows; impact threshold now scales with g (fixed resting-stack micro-bounce)
- T025 · zod settings store (8 groups per spec table, versioned, localStorage, field-by-field fallback, reset per group, export without secrets/import), applySettings effect wired to gestures (pinch, hold multiplier, toggles, smoothing), palm sign, max hands, theme/colour-blind/big text/CSS vars, cursors, mirror, readout precision, performance detect interval, physics defaults; Settings dialog with keyboard tabs; toolbar re-renders on command registration
- T026 · LockStage (palm facing camera, ≥80 % frames, < 40 px, 1000 ms × hold multiplier, 1.2 s cooldown, re-arm after pose break, settings toggle), recognizer blocks hand sources while locked (mouse/keyboard still work), L command, recorded 🔒 HUD badge, cursor lock ring; 9 fixture tests + e2e
