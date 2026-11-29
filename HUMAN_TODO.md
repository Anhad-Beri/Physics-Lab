# HUMAN TODO

Things Claude Code couldn't finish without a human. Each entry lists what's needed, where it goes, and how to verify.

<!-- Example
## T017 · Hand tracking with a real webcam
- Needed: try pinching with a real webcam and adjust if it triggers too easily or not at all
- Where: Settings → Hands → pinch sensitivity (default 0.28)
- Verify: pinch-grab a ball 10 times in a row without misses or accidental grabs
-->

## T017 · Hand tracking with a real webcam (verify by eye)
- Built and tested with Chromium's fake camera (models load locally, GPU→CPU fallback, no errors). A synthetic camera can't show a real hand, so pinch feel is unverified.
- Needed: run `npm run dev`, choose camera mode, and pinch-grab a ball 10 times in a row. Check the cursor sits between thumb and index tip, follows smoothly, and that left/right are not swapped (mirror on).
- Where to tune: Settings → Hands (pinch sensitivity, default 0.28; smoothing α 0.45/0.6) once T025/T086 land; code defaults in `src/input/gestureSettings.ts`.
- Verify: no missed or accidental grabs over 10 tries; cursor lag feels < 100 ms.

## T031 · Measure hand-detection cost on real hardware
- **What:** with a real webcam, open the app, start camera mode and run `__livelab.app.hands.detectMs` in the console a few times (or watch for the `[perf] hand detection … ms` info log).
- **Why:** if it's regularly > 8 ms, hand tracking should move to a Web Worker (see DECISIONS, "Hand detection stays on the main thread").
- **Verify:** note the numbers (GPU and CPU delegate) in `docs/DECISIONS.md`.
