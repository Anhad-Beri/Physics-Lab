# LiveLab: instructions for Claude Code

## Mission
Build **LiveLab** from scratch to completion: a browser app that lets teachers record physics lectures from their laptop webcam while interacting with on-screen physics using their bare hands (pinch, draw, gestures, voice). It must handle recording, export and sharing.

The whole product is specified in this repo. Your job is to build **every task in `TASKS.md`**, in order, until none are left unchecked.

## How you work (autonomous loop: read this carefully)
You are running unattended. The user wants to start you once and come back to a finished product.

1. **At the start of every session (and after any context compaction)**, read, in this order: this file → `PROGRESS.md` (where you left off) → `TASKS.md` (the next unchecked task). Read the spec files a task references *before* implementing it.
2. Take the **first unchecked task** (`- [ ]`) in `TASKS.md`. Implement it fully, following its spec and its **Done when** line.
3. Verify: `npm run check` (typecheck + lint + unit + physics tests) must pass, plus `npm run e2e` when the task touches UI flows. Add or extend tests for what you built (see `docs/specs/10-testing.md`).
4. Mark the task `- [x]`, append a 1–3 line entry to `PROGRESS.md` (task id, what was built, anything notable), and **commit** with a conventional commit message (`feat(gestures): fist hold toggles pause [T043]`).
5. **Immediately continue with the next task.** Never stop to ask for confirmation, approval or review. Never end your turn with a question or a summary while unchecked tasks remain. There are no checkpoints between groups of tasks; the headings in `TASKS.md` are only for organization.
6. If a task is genuinely impossible without a human (e.g. a physical webcam to tune by eye, or no network access to download models):
   - build everything that *can* be built (code, mocks, tests, feature flag, docs)
   - mark the task `- [~]` and add a precise entry to `HUMAN_TODO.md` (what is needed, where to put it, how to verify)
   - **move on.** Never mark something `[~]` just because it is hard.
7. If a test fails and you can't fix it after a few serious attempts, note it in `PROGRESS.md` under "Known issues", keep the test (`it.todo` or `skip` with a reason) and continue. Come back to known issues in task T136.
8. Make reasonable decisions yourself when the spec is silent. Record any decision with trade-offs in `docs/DECISIONS.md` (date, decision, why, alternatives).
9. A Stop hook (`.claude/hooks/keep-going.sh`) blocks you from stopping while unchecked tasks remain. When it fires, just continue with the next task.
10. You are finished only when every task in `TASKS.md` is `[x]` or `[~]`, `npm run check && npm run e2e && npm run build` pass, and `PROGRESS.md` ends with a "Final summary" section.

**Context hygiene:** keep `PROGRESS.md` current so a fresh session can resume instantly. Don't paste huge files into context; read only the spec sections you need. Prefer small, focused files (< 400 lines).

## Locked tech decisions (don't change without a DECISIONS.md entry)
- **Vite + TypeScript (strict)**, ES modules. Multi-page: `index.html` (app), `phone.html` (phone remote), `student.html` (student view/play).
- **Preact + @preact/signals** for HTML UI. The stage is **Canvas 2D** (not DOM).
- **Matter.js 0.19** physics (npm `matter-js`) plus custom force models (see the gotchas below), and **poly-decomp** for concave shapes.
- **@mediapipe/tasks-vision 0.10.x**: HandLandmarker, FaceDetector, ImageSegmenter. Models and wasm are served locally from `public/` (downloaded by `scripts/fetch-models.mjs`), never from a CDN at runtime.
- **Recording:** WebCodecs (`VideoEncoder` H.264 + `AudioEncoder` AAC/Opus) → **mp4-muxer**. MediaRecorder WebM fallback.
- **Storage:** IndexedDB via `idb`. Validation via **zod**. **lz-string** for share links. **pdfjs-dist** for PDF import. **qrcode** for QR. **peerjs** for WebRTC (phone remote, live students).
- **Tests:** Vitest (unit + headless physics in Node), Playwright (Chromium with fake camera/mic flags).
- **Lint/format:** ESLint (typescript-eslint) + Prettier. **PWA:** vite-plugin-pwa.
- Optional: AI quiz uses the user's own Anthropic API key, entered in Settings at runtime (no build-time keys).

## Out of scope for this build (don't build these; they may be added later)
- YouTube upload, Google Drive save, or any Google OAuth integration (teachers download the MP4 and upload it themselves).
- Desktop app (Tauri/Electron) or a native virtual camera driver (Zoom works through the OBS guide + output window).

## Architecture (full detail in `docs/ARCHITECTURE.md`)
- **Stage:** a fixed logical stage of **1600 × 900 px = 16 m × 9 m (100 px/m)**. The ground surface is at stage y = 860. Physics runs in stage pixels. A `View` transform maps the stage to the window and to the recording output, so physics never depends on the window size.
- **Recorded vs private:** everything drawn on the **stage canvas** is recorded (things, chalk, captions, readouts, graphs, menu, cursors, HUD). HTML UI (toolbar, panels, notes, dialogs) is **never** recorded. Keep this split. It is a core product feature.
- **One input model:** camera hands, mouse/touch, keyboard, clicker, voice and phone remote all feed the same `GestureRecognizer → InteractionController → Tool` pipeline. Every interaction must work with mouse and keyboard as well as hands (tests rely on this).
- **Equipment registry:** every equipment type is one module implementing `EquipmentDef` (create, serialize, draw, hitTest, props, readout, synonyms, menu entry). Adding an item never requires touching the renderer or the parser core.
- **Undo** is snapshot-based (scene JSON) via `history.ts`. All mutations go through commands that push history.
- **Clock:** fixed physics step of 1/60 s of *simulation* time, an accumulator driven by real time × `timeScale`, plus pause and frame-step. Slow-mo never changes the step size.
- `window.__livelab` test API (dev/test builds only): inject fake hand frames, run commands, read state, step physics.

## Physics gotchas (already learned in the prototype; don't relearn them)
- Units: `engine.gravity.y = g / 10` (100 px/m with Matter's gravity scale of 0.001). Matter velocity is px per 16.67 ms step, so **m/s = |v| × 60 / 100**. Set mass in kg with `Body.setMass`.
- `Body.setStatic(true)` forces friction to 1 and restitution to 0, and bodies created with `isStatic: true` get the same treatment. Set surface properties **after** creation, and restore an object's own values after unfreezing.
- **Matter's friction is unrealistically sticky** on slopes (warm-started tangent impulses). All static surfaces use Matter friction 0, and LiveLab applies **its own Coulomb friction** per contact (μ·N along the contact tangent, static hold when the driving force ≤ μN), applied at the contact point so circles roll. See `docs/specs/01-physics-and-equipment.md` §2.
- `frictionAir` doesn't depend on mass, so a feather would fall like a bowling ball. Use the custom quadratic drag: ∝ width × speed², divided by mass, with the per-step velocity reduction capped at 0.9.
- **Springs** use a manual Hooke force (k in N/m → Matter force = k × Δx_px × 1e-6) so the period depends on mass. **Pendulums** use a rigid constraint (stiffness 1).
- Cap speed at 45 px/step (anti-tunnelling) and rescue any body that leaves the stage.
- The prototype (`docs/prototype/index.html`) shows working versions of these. Port the logic, not the single-file structure.

## Product rules
- **Teaching first:** numbers shown to students must be physically right. Every preset and template has a validation test (`docs/specs/01-physics-and-equipment.md` §9).
- **Never lose a take:** undo, reset scene, pause, crash-safe recording.
- **Few gestures, clearly confirmed:** every pose gesture needs a hold and on-screen feedback; gesture lock always works.
- **Private by default:** no uploads unless the user explicitly triggers an export or share. Works offline after the first load.
- Accessibility: everything is reachable by keyboard; colour-blind-safe palette available.

## Commands (create these in T001)
```
npm run dev          # Vite dev server
npm run build        # production build (all pages)
npm run preview
npm run typecheck    # tsc --noEmit
npm run lint
npm run test         # vitest unit
npm run test:physics # vitest physics validation suite (node)
npm run check        # typecheck + lint + test + test:physics
npm run e2e          # playwright (chromium, fake media)
npm run models       # node scripts/fetch-models.mjs
```

## Definition of done (every task)
- Meets the task's **Done when** and the referenced spec section.
- Tests added or updated; `npm run check` is green (and `npm run e2e` if UI flows changed).
- No console errors in the e2e smoke flow. No `any` unless justified in a comment.
- Works with mouse + keyboard; works with hands (via FakeHandSource tests) when it is a gesture feature.
- Committed, checked off in `TASKS.md`, and logged in `PROGRESS.md`.

## File map
- `TASKS.md`: the ordered build list (source of truth for what's next)
- `PROGRESS.md`: your running log (resume point)
- `HUMAN_TODO.md`: things that need the human
- `docs/PRODUCT_PLAN.md`: product vision, personas, teacher journey (why)
- `docs/ARCHITECTURE.md`: folders, modules, interfaces, data schemas (how)
- `docs/specs/01..10-*.md`: detailed feature specs with acceptance criteria
- `docs/prototype/index.html`: working v1 prototype (reference only)
- `docs/DECISIONS.md`: your decision log (create it)
