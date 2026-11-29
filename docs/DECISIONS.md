# Decision log

Format: date · decision · why · alternatives considered.

## 2026-11-28 · TypeScript 6.0 instead of 7.x
- **Why:** `typescript-eslint` 8.x peers on `typescript <6.1`; TS 7 (native port) breaks the lint toolchain.
- **Alternatives:** TS 7 with lint disabled for type-aware rules (rejected: lint is part of `npm run check`).

## 2026-11-28 · `@types/matter-js` pinned to 0.19.8
- **Why:** runtime is locked to `matter-js@0.19.0`; 0.20 types describe APIs that 0.19 lacks.

## 2026-11-28 · Work on a `build` branch
- **Why:** the repo's default branch should not receive the autonomous build directly; the human can merge `build` when happy.

## 2026-11-28 · ESLint flat config (`eslint.config.js`) instead of `.eslintrc.cjs`
- **Why:** ESLint 10 only supports flat config. ARCHITECTURE §1 listed `.eslintrc.cjs` from an older plan.

## 2026-11-28 · Physical inertia for dynamic bodies
- **Decision:** `world.addBody` divides Matter's inertia by 4 once per body (`physicalInertia`).
- **Why:** Matter scales polygon inertia ×4 (`Body._inertiaScale`) for stability; discs then roll with a = g·sinθ/3 instead of 2/3·g·sinθ. Teaching numbers must be right.
- **Trade-off:** slightly less stable tall stacks. Alternatives: keep ×4 (wrong physics), per-type opt-in (easy to forget).

## 2026-11-28 · Friction application points
- **Decision:** circles use one exact contact under the centre with rotational effective mass; polygons resting on a face (2+ contact points) are held/slid as a whole at the centre (k = 1/m); single-point polygon contacts use the contact point with rotational effective mass.
- **Why:** treating two face points independently with rotation under-holds a box (the normal contacts block that rotation) and it creeps.

## 2026-11-28 · Restore circle spin after the solver
- **Decision:** for circles touching only static surfaces, ω after the step is set to the value predicted from the step's torques.
- **Why:** Matter circles are polygons; each vertex contact is an inelastic impact that drains ~25% of spin in 0.5 s even with 64 sides, so rolling acceleration came out 20% low.

## 2026-11-28 · Radial menu layout and hand click-through reach
- **Decision:** the root ring is two concentric rings: 6 Quick items inside (R 100) and the category ring outside (R 190). A category opens one ring of up to 12 entries (10 items + ▶ more + ↩ back). HTML click-through maps a hand's stage position to the window with `stageToClient` and uses `elementFromPoint`, so UI outside the stage rectangle (toolbar, side panel) can be reached only by hands whose stage position falls outside 0–1600 × 0–900.
- **Why:** the spec asks for "categories ring + Quick slot" with at most 12 per ring. 10 categories + 6 quick items would not fit in one ring, and putting quick items one level deeper would slow the most common action. Keeping the cursor tied to the camera image keeps it on the teacher's visible hand.
- **Alternatives:** map camera hands to the whole window. That makes the toolbar easier to reach, but the cursor no longer lines up with the hand in the video. A configurable "reach" margin can be added during real-webcam tuning (HUMAN_TODO T017).

## 2026-11-28 · Ideal restitution for dynamic–dynamic impacts
- **Decision:** `physics/forces/impacts.ts` records normal velocities at Matter's `collisionStart` (before resolution) for pairs of dynamic bodies closing faster than 0.5 px/step. After the step it sets the normal components to the ideal 1-D result with e = max(restitution); tangential components and spin stay as Matter left them.
- **Why:** a 1 kg box hitting a 3 kg box with e = 1 kept only ~40% of its KE in Matter (two-point contacts, iterated and warm-started). The collision preset has to show textbook numbers (−2.7 / +2.7 m/s). Momentum was already exact and stays exact.
- **Alternatives:** raise velocity iterations (barely helps); swap boxes for circles in the preset (hides the problem); a full custom contact solver (overkill).

## 2026-11-28 · Presets as builders that emit SceneJSON
- **Decision:** each experiment preset is a small builder run against a headless `Lab` with deterministic ids. The result is serialized to SceneJSON, and loading always goes through `loadScene`.
- **Why:** builders can use equipment geometry (e.g. a box on the ramp surface) without hand-writing per-type `data` blobs, while what actually gets loaded and validated is plain SceneJSON (the same path as lessons and share links).

## 2026-11-28 · Gesture lock blocks hands only
- **Decision:** while gestures are locked, camera, fake and phone hands produce no events except lock toggles (running pinches are released cleanly). Mouse, touch and keyboard keep working.
- **Why:** the lock exists so a teacher can talk with their hands in front of the camera without triggering anything. Locking out the mouse too would leave them with no way to drive the app except unlocking by palm. The `L` key toggles the lock as well.
- **Alternatives:** lock every input (spec wording "no events"), which makes recovery harder for no benefit.

## 2026-11-28 · Blank screen (B) before layouts exist
- **Decision:** until the compositor layouts land, B hides the stage content layers (floor, things, vectors, readouts, sound, menu) and keeps the camera background, chalk, HUD and cursors. The compositor task will turn this into a temporary switch to the `teacher` layout (spec 07 §1).
- **Why:** clickers send B as soon as the keyboard map exists. Hiding layers gives the same visible result now, without a stub layout.
- **Alternatives:** wait for the compositor (B would do nothing until then).

## 2026-11-28 · Keys for features that don't exist yet
- **Decision:** KEYMAP lists every spec key now. A key whose command isn't registered yet does nothing, and the cheat sheet greys it out as "coming soon". The e2e table test only checks registered commands, so coverage grows on its own as features land.

## 2026-11-28 · Hand detection stays on the main thread (for now)
- **Decision:** HandLandmarker keeps running on the main thread in VIDEO mode. `CameraHandSource.detectMs` records the cost of each detection, and the app logs `[perf] hand detection … > 8 ms` once when it goes over the 8 ms threshold from spec 09 §4.
- **Why:** this machine has no real webcam, so the cost can't be measured here. The GPU delegate usually takes 3–6 ms per detection on recent laptops. A worker adds ImageBitmap transfer and one frame of latency to the cursor. Performance mode (15 fps detection, 1 hand) already bounds the cost on slow machines.
- **Revisit:** if a real-hardware run logs > 8 ms (HUMAN_TODO), move detection into `vision/handWorker.ts`: transfer an ImageBitmap with OffscreenCanvas and keep the same `ingest()` path. The source/ingest split already allows this.
- **Alternatives:** build the worker now without measuring (more complexity and latency for unknown gain).

## 2026-11-28 · Performance mode hysteresis; deterministic in tests
- **Decision:** auto mode turns on after 3 s of average frame time > 20 ms and turns off only after 15 s below 12 ms, so the mode itself (which makes frames faster) doesn't flap. Frame gaps are clipped at 250 ms (background tabs). In e2e (`--mode test`) the device heuristic and the slow-frame rule are disabled unless `?perf` is set, because CI machines are small and slow.

## 2026-11-28 · Recording pipeline details
- **Audio clock:** audio timestamps come from a running sample counter instead of the track's timestamps, and video timestamps from active (unpaused) wall time. Pause therefore leaves no gap in either track and a single file results. Drift over a lecture-length take is negligible (both clocks run at real time while recording).
- **Mono:** mic input is downmixed to mono f32-planar before AudioEncoder (spec: mono 128 kbps). The sample rate is read from the first AudioData, so the muxer is configured correctly whatever the device rate.
- **Codec fallback:** H.264 High → Main → Baseline (level 4.0). AAC → Opus-in-MP4 (Playwright's Chromium has no AAC encoder). If no H.264 encoder exists at all, the app falls back once to MediaRecorder WebM.
- **ffmpeg.wasm conversion (WebM → MP4) skipped:** it is ~30 MB and only matters in browsers without WebCodecs. The review shows a "WebM" label instead.
- **Compositor:** until T088 every layout records as `full` (the stage plus camera background, through a View fitted to the output, keeping the spotlight zoom). The vertical preset letterboxes for now.

## 2026-11-28 · Crash safety granularity; recording e2e project
- **Decision:** muxer writes (fragmented MP4, ≥ 1 s fragments) and encoded chunks are buffered and flushed to IndexedDB every 2 s, plus a best-effort flush on `pagehide`. A crash loses at most the last ~1–3 s. Recovery rebuilds the file from the stored writes; a fragmented MP4 with no final fragment still plays.
- **Why:** writing on every muxer callback would mean ~60 IndexedDB transactions per second for little gain.
- **E2E:** the encoding specs (`record.spec.ts`) run in a separate Playwright project that depends on the main one, serially, so software H.264 encoding doesn't starve the timing-sensitive gesture and fps specs.

## 2026-11-28 · PWA caching and e2e projects
- **Decision:** the service worker precaches the app shell (html/js/css/icons, ~640 KB). MediaPipe wasm and models (~41 MB) use a cache-first runtime cache named `livelab-vision-v0.10`; bump it when assets change. The first time the app reports "offline ready", it warms the hand/face/segmenter models and the SIMD wasm in idle time, so hand tracking works offline after the first load.
- **Why:** precaching 41 MB on every app update is too heavy, and three wasm variants exist but only one is used.
- **Icons:** generated from `public/icons/logo.svg` by `scripts/gen-icons.mjs` (Playwright's Chromium renders the SVG). The PNGs are committed.
- **E2E layout:** projects run in this order: `chromium` (main) → `timing` (fps/throw-speed specs) → `recording` (encoders, serial). `pwa` runs against `vite build && vite preview` on port 4175. Local workers are 3. Parallel load had been skewing fps and throw-speed assertions.

## 2026-11-28 · Drawn tracks are one compound static body; contact normals use the colliding part
- **Decision:** a freehand track is a single Matter compound (rectangles per segment + joint circles), with Matter friction 0 on every part and μ on the root (custom Coulomb model). ContactTracker now orients the contact normal from the colliding *part's* centre instead of the root body's centre.
- **Why:** one thing = one body keeps selection, undo, serialization and "make dynamic" simple. A compound's centroid can sit on the wrong side of a segment (inside a U), which flipped normals; part centres lie on the surface midline, so they're always right. For simple bodies the part is the root, so nothing else changes.
- **Alternatives:** one static body per segment (many bodies per thing, makes dynamic mode awkward); a chamfered polygon (concave shapes need decomposition anyway).

## 2026-11-28 · Shape recognizer checks straight edges before circles
- **Decision:** closed strokes are tested for a 3/4-corner polygon whose outline fits its corners (mean distance / √area < 0.05) *before* the circle test. U shapes also need one smooth bend (net turning > ~100° with little back-and-forth). Lines steeper than 60° become walls, others platforms. Rectangles map to boxes via a new `aspect` param; mass scales by area to a "nice" value.
- **Why:** with the spec's circle threshold (radius CV < 0.12), squares (CV ≈ 0.1) were read as circles, and random scribbles matched U and triangle. With these checks the synthetic suite scores ≥ 99% on circles, rectangles and triangles and ≥ 91% on scribbles across seeds.
- **Alternatives:** tighten the CV to ~0.07, which rejects noisy hand-drawn circles; a learned classifier (overkill, and opaque).

## 2026-11-29: FBD tension for the pendulum from radial dynamics
- **Decision:** the pendulum's tension arrow is T = m(v²/L − g·û) (û = bob → pivot), not from Matter's constraint correction impulses.
- **Why:** the rod is rigid (stiffness 1), so the radial equation is exact and noise-free; Matter does not expose per-constraint impulses. Ropes keep the solver's smoothed tension (already validated in T050).
- **Alternatives:** differencing the constraint correction per step (noisy, needs smoothing and private Matter internals).
- Normal and friction come straight from the custom Coulomb model's per-body info; body-on-body normal forces (stacks) aren't drawn yet. Add a provider to `fbdProviders` if needed.

## 2026-11-29: Energy bookkeeping fixes (T060)
- **Half-step velocity:** Matter's `velocity` is the displacement over the last step (v at t − dt/2). `physics/velocity.ts` records per-step history and `velocityNow` returns v + (v − v_prev)/2 (exact under constant acceleration, 0 at rest, falls back to raw after an external setVelocity). `speedOf` (all readouts, KE, graphs) uses it.
- **Height from vertices:** `heightOf` used `bounds.max.y`, but Matter pads bounds by the velocity in the direction of motion, so a falling body read ≈ v px low. It now uses the lowest vertex. With both fixes, KE + PE in free fall stays constant to < 1% (it used to drift 2%).
- **Pendulum integrator:** Matter's rigid constraint (position projection plus warm-started impulses) bled about half the swing energy in 10 s, whatever the iteration counts. The pendulum now integrates θ/ω itself (symplectic Euler, gravity from the engine, air drag on ω) and poses the bob with a chord velocity (Matter's semantics). It resyncs from Matter's result on any step where the bob touched something, or when it was moved externally (grab, prop edit), so collisions and grabbing still work. Swing energy stays within 3% over 10 s.
- **Alternatives:** a central-difference velocity (needs the future frame); energy-rescaling hacks (wrong with drag and collisions); a custom constraint solver for every rod (bigger change; rods/ropes in links.ts already use our own solver).

## 2026-11-29 · Scene format versioning (T067)
- **Decision:** `migrate()` upgrades step by step via `MIGRATIONS[v]` (v → v+1) up to `SCENE_VERSION`; files from a newer version are refused with `NewerVersionError` ("update LiveLab") instead of a best-effort parse. Unversioned objects with `objects` (prototype era) are treated as v0.
- **Why:** silently dropping unknown fields from a newer file and then autosaving over it would lose a teacher's work.
- **Alternatives:** lenient parse of newer files (risk of data loss on re-save); a separate version per lesson and scene (unnecessary while they evolve together).

## 2026-11-29 · Lesson steps (T071)
- **Decision:** stepping forward in Edit mode switches to Present mode; Previous rewinds by reloading the setup and re-applying earlier steps instantly (waits skipped). The saved setup is always the scene start. Recording steps diffs the stage against the state after the previous step; "Done" rebuilds the start (start world/caption/tools, things a step shows saved hidden). Hidden things leave the physics world.
- **Why:** in Edit mode every change rewrites the setup, so playing a step there would bake step effects into the start state. Re-applying steps from the setup makes Previous deterministic without inverse actions.
- **Alternatives:** inverse actions per step (fragile for release/physics); keeping hidden bodies in the world as sensors (they would still exert forces via constraints/springs).

## 2026-11-29 · Pose holds re-arm (T076)
- **Decision:** besides the 600 ms per-hand cooldown, a pose that fired must be released (< 50 % of a short recent window) before it can fire again.
- **Why:** with only a cooldown, a teacher holding a fist for 2 s would toggle pause 3 times; one deliberate hold should do one thing.
- **Alternatives:** a long cooldown (blocks quick follow-up gestures), repeat-on-hold (useful only for stepping, not toggles).

## 2026-11-29 · Two-hand transforms are relative (T084)
- **Decision:** `EquipmentDef.twoHand(t, g, ctx)` receives a `TwoHandGesture` (scale = d/d₀, rotation = Δangle, shift, start snapshot of data/pose) instead of the raw hand points, and applies changes relative to the start.
- **Why:** with absolute hand angles a ramp jumps to the hands' angle on the first frame; relative changes match the spec ("rotation = angle_now − angle_start") and feel like holding the object.
- **Notes:** lens, mirror and magnet don't exist yet; their equipment tasks implement `twoHand` (rotate, focal length via scale / rotate). Grabs begun by the two pinches are cancelled when the pair forms (`InteractionController.cancelHand`).

## 2026-11-29 · One layout composer for preview and output (T088)
- **Decision:** `drawLayout()` (recording/compositor.ts) draws both the window preview and the recorded output from a pure `planLayout()`; the window's View is taken from the composed stage mapping so input stays aligned. The camera is no longer drawn by the stage's background layer. Layout changes crossfade for 400 ms (each target re-renders the previous layout into a buffer during the fade). B = temporary teacher layout.
- **Why:** "the preview matches the output" by construction; layouts stay data (rects) that unit tests can check.
- **Alternatives:** render once to an offscreen output and scale it into the window (input mapping and HTML overlays get harder; blurrier preview); geometric tweening between layouts (nicer, more code; crossfade is enough for a 400 ms cut).

## 2026-11-29 · Circuit board is one thing; the grid is the netlist (T104)
- **Decision:** the circuit board is a single `circuit` thing holding parts between 40 px grid points; terminals on the same grid point are one node (no explicit join list). After every edit the board is tidied: wires split at any terminal lying in their middle (T-junctions connect), a wire spanning exactly a component's terminals is removed (dropping a part onto a wire inserts it in series), zero-length and duplicate wires go. Props depend on the selected part (`EquipmentDef.propsFor`); wiring uses new `onGrabStart` / `onGrabEnd` hooks so a drag from a grid point draws a wire.
- **Why:** snapping by construction makes "terminal snapping" exact and the solver input trivial; one thing keeps undo, serialization and the readout simple.
- **Alternatives:** each component as its own thing with explicit wire endpoints (free placement anywhere, but snapping and netlist building get fiddly); keeping a wire that shorts a dropped part (physically "honest" but surprising for teachers).

## 2026-11-29 · Field-model scaling for magnets and charges (T105, T106)
- **Decision:** magnets are two softened inverse-square poles (N = +, S = −) sharing `physics/fields.ts` with charges. "16 field lines per unit charge" uses 5 μC as the display unit (a ±5 μC charge draws 16 lines; minimum 4). Charges apply the physical Coulomb force × 20 (capped 30 N per pair) so motion is visible; readouts show the physical F for the shown separation and say "motion scaled ×20". Magnet forces use an arbitrary constant and are labelled "forces not to scale".
- **Why:** physically sized μC forces barely move 0.1 kg bodies; 16 lines per μC would draw 80+ lines per charge and clutter the stage.
- **Alternatives:** tiny masses (unreadable readouts / instability on contact); true dipole-moment maths for magnets (harder to draw; pole model gives the textbook picture).

## 2026-11-29 · Phone remote transport and auth (T116)
- **Decision:** `live/peer.ts` hides the transport behind `Transport` (host/connect, JSON messages). PeerJS (lazy-loaded) is used in real use; `?remote=bc` switches to a BroadcastChannel transport between tabs of one browser, used by unit tests (Node has BroadcastChannel) and e2e. The phone must send `hello` with the 6-character key from the QR link before anything else; wrong keys are rejected and the phone stops retrying; only a whitelist of commands (`PHONE_COMMANDS`) may run. State is pushed at most 4 Hz and only when something shown changed (recording time to the second).
- **Why:** CI has no broker/second device; a fake transport keeps the real host/client/protocol code under test. The key stops anyone who guesses the peer id from driving the lesson.
- **Alternatives:** mocking PeerJS objects (tests the mock more than the code); our own signalling server (out of scope; the broker URL setting covers self-hosting).

## 2026-11-29 · Lesson templates are generated from builders (T117)
- **Decision:** templates are written as TypeScript builders that place real equipment on a headless Lab, and `npm run templates` writes `src/lessons/templates/*.json` (plus `index.json` for the picker). A physics test rebuilds them and fails if the committed JSON differs. The app only loads the JSON (lazy chunks), never the builders.
- **Why:** hand-written JSON would have to repeat each equipment type's serialized data (bodies, defaults, ids) and goes stale whenever an equipment module changes; builders reuse `create`/`serialize`, and the drift check keeps the spec's JSON files real.
- **Alternatives:** hand-written JSON (fragile); building templates at runtime in the app (pulls the builders into the bundle, and there is no reviewable JSON).
- TIR scene uses a prism rather than a rectangular block: light entering a rectangle's face from outside can never exceed the critical angle at the opposite parallel face.

## 2026-11-29 · Student play mode reuses boot() with a `student` flag
- **Decision:** student.html calls the same `boot()` as the app with `{ student: true }`: the full engine, equipment, tools, steps and cards, minus teacher-only setups (recorder and everything after a take, notes, rehearse, phone remote, voice, templates, output window, segmentation/auto-framing, onboarding). Toolbar buttons whose command is missing or teacher-only are hidden (not disabled). Students' lessons live in their own IndexedDB (`livelab-student`), never the teacher's library. Links strip speaker notes and image assets (too big for a URL; > 8 KB → share the .livelab file).
- **Why:** "same engine/tools" is guaranteed by construction; one code path to test.
- **Alternatives:** a separate slimmer student bundle (smaller download, but tools would drift apart); a read-only viewer (doesn't meet "play with it").
- Predict cards in student mode need an answer first (tap an option or 1–4); the card then moves on and the ✔ shows after the experiment, as in class.

## 2026-11-29 · AI quiz uses the official Anthropic SDK in browser mode
- **Decision:** `integrations/aiQuiz.ts` calls the Messages API through `@anthropic-ai/sdk` (lazy-loaded chunk, only when the teacher clicks "Make summary & quiz") with `dangerouslyAllowBrowser: true`, which sends the `anthropic-dangerous-direct-browser-access` header the spec asks for. Structured output (`output_config.format` from a zod schema) shapes the JSON; the result is validated again with a stricter zod schema (5 questions × 4 options, valid answer index, ≤ ~120-word summary). `create()` rather than `parse()` so a refusal (`stop_reason: "refusal"`) is reported as such instead of as a parse error. For models that support it (default `claude-sonnet-5-5`), the server-side refusal fallback (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`) is on; other model ids are sent without it.
- **Why:** typed errors (bad key / rate limit / network) map to clear messages; tests inject `fetch` so they never touch the network.
- **Alternatives:** raw `fetch` (smaller, but hand-rolled error handling and headers).
- **Privacy:** only the transcript text and scene titles are sent, only on an explicit click; the key stays in local settings and is stripped from settings exports and diagnostics.

## 2026-11-29 · Workers revisited after the performance pass (T133)
- **Measured:** physics step with 100 piled-up bodies 0.75 ms (Node); a presented frame with 50 bodies + trails + 2 graphs 1.4 ms mean / 1.8 ms p95 (headless Chromium); heap +1.2 MB over 2 min stepped.
- **Decision:** keep physics and rendering on the main thread (no physics worker): the budget is 16.7 ms and we use < 2 ms, and a worker would add a frame of latency to grabs plus state copying for the canvas. The vision worker decision stands (no webcam here to measure; performance mode bounds the cost).
- **Hotspot fixed:** motion trails stacked hundreds of coincident points per body at rest, each rasterised with round joins; trails now keep points ≥ 2 px apart, and `ReplayBuffer.path` reuses the body's column instead of scanning each frame.
- **Measurement note:** a tight synchronous loop of ticks never presents the canvas, so Chromium batches the work and stalls every 30–70 frames (≈ 7 ms mean); the perf test paces frames with rAF like the app and logs both numbers.
