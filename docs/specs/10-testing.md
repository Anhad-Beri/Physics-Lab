# Spec 10: Testing and quality

## 1. Test layers
| Layer | Tool | Location | Runs in |
|---|---|---|---|
| Unit | Vitest (jsdom where DOM is needed) | `tests/unit/**` | `npm run test` |
| Physics validation | Vitest (node env, no DOM; physics + equipment modules only) | `tests/physics/**` | `npm run test:physics` |
| Gestures | Vitest + hand fixtures | `tests/gestures/**` | part of `npm run test` |
| E2E | Playwright, Chromium with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` (and `--use-file-for-fake-video-capture` with a generated .y4m if useful) | `tests/e2e/**` | `npm run e2e` |
| Visual | Playwright `toHaveScreenshot` (maxDiffPixelRatio 0.02) for key screens | `tests/e2e/visual/**` | part of e2e |

## 2. Architecture rules that enable testing
- Physics, equipment, drawing/recognizer, parser, serializer, solver, chapters/SRT and trim selection are **pure TS modules with no DOM dependency** (canvas drawing lives in `draw()` functions only).
- `window.__livelab` test API (ARCHITECTURE §10) drives the app in E2E: inject hand frames, run commands, step time deterministically (`pause()` then `step(n)`).
- The frame loop can run in **manual mode** for tests (no rAF; `tick(dtMs)` called by the test).

## 3. Required E2E flows (all must pass at the end)
1. Start → mouse mode → equip ball via hold menu → grab and throw → speed > 2 m/s.
2. Start → fake camera mode → injected hand: pinch-hold → menu → slide to Box → release → a box exists → pinch-grab and move it.
3. Every experiment preset and every lesson template loads, runs 3 s (stepped), zero console errors, no NaN.
4. Draw: circle stroke → ball; rectangle → box; triangle → ramp; open curve → track, and a ball rolls along it; chalk stroke persists; eraser removes it.
5. Gestures via fake hands: lock/unlock; fist toggles pause; thumbs-up releases; peace next scene; callMe replay; two-hand rotate ramp by 20° ± 3°.
6. Lesson: create 2 scenes with steps, navigate with keys, reload → autosaved lesson restored; export → import `.livelab` round-trip identical.
7. Recording: preflight → countdown → 5 s → pause 2 s → resume 3 s → stop → review duration ≈ 8 s (±0.6) → MP4 parses (mp4box.js) with video + audio tracks. Trim to 2–6 s → a valid MP4 ≈ 4 s.
8. Crash recovery of a recording after reload.
9. Circuit builder: build battery + 2 bulbs in parallel → readouts match the solver; open the switch → zero current.
10. Share link → student.html loads the lesson and lets you grab an object; live mode with a mocked PeerJS transport syncs positions and votes.
11. Settings persist across reloads; the big-text theme renders (visual snapshot).
12. Keyboard-only full flow (no mouse): add box via the command bar, select, change mass, release, record 2 s.

## 4. Performance checks
- `tests/e2e/perf.spec.ts`: a scene with 50 dynamic bodies + trails + 2 graphs, stepped for 300 frames: average frame time (render + physics) < 10 ms in headless Chromium on CI hardware (log the actual value). The physics step with 100 bodies < 4 ms in node.
- No memory growth > 50 MB over a 2-minute stepped run (replay buffer bounded).

## 5. Quality gates (every task)
- `npm run check` green. `npm run e2e` green when UI flows changed (always green at the end).
- New modules come with tests; bug fixes come with a regression test.
- No console errors/warnings in the E2E smoke flow (fail the test on `console.error`).
- Lint clean, strict TS. Avoid `any` (justify in a comment if unavoidable).
