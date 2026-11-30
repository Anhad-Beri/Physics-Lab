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

## T089 · Background cutout quality with a real person (verify by eye)
- Built and tested with Chromium's fake camera (selfie segmenter loads locally, every mode renders, performance mode halves the work). The fake camera is a test pattern, so edge quality on a real person is unverified.
- Needed: `npm run dev`, camera mode, toolbar "Camera background" → Blur, Replace, Remove; also Layout → Board (bubble cutout).
- Where to tune: `src/render/segmentation.ts` (`FEATHER_PX` 3, `MASK_KEEP` 0.6, `BLUR_PX` 12).
- Verify: hair and shoulders keep clean edges with no halo flicker while moving; hands in front of the body stay visible.

## T116 · Phone remote on a real phone (PeerJS broker)
- Built and tested end to end with the same-browser BroadcastChannel transport (`?remote=bc`); CI can't reach the public PeerJS broker or a second device.
- Needed: `npm run build && npm run preview -- --host` (or the deployed HTTPS site), laptop and phone on any network with internet.
- Verify: toolbar 📱 → scan the QR with the phone → status "Connected", toolbar shows 📱✓ and a toast; Next / Release / Pause / Record work; notes and the recording timer update; turn the phone's Wi-Fi off and on → it reconnects by itself. If the school network blocks the public broker, set Settings → Live → broker URL to your own PeerJS server.

## Live class on real devices (T125)
- **What:** the live class is tested with the same-browser BroadcastChannel transport. Check it over PeerJS with real devices: teacher laptop → 🔴 Go live; 2–3 phones/laptops on other networks open `student.html` and type the code (or scan the QR).
- **Verify:** students see the ball move smoothly (≈ 0.15 s behind), chalk and laser appear, a pause shows, the toolbar shows the student count; with ~30 students the teacher's frame rate stays ≥ 50 fps (Settings → Performance overlay). If the public PeerJS broker is blocked at school, set your own server in Settings → Live.

## Final check · Re-run the E2E suite on an idle machine
- **What:** `npm run e2e` with nothing else heavy running (close other Chrome windows; plug the laptop in so it isn't in power-saving mode).
- **Why:** at the end of the build the machine slowed down (headless frame rate fell from 60 to 30 fps), and two wall-clock timing specs (`frameloop.spec.ts` ≥ 50 fps, `smoke.spec.ts` smoke 1 throw speed) failed, including on a commit that had passed three full runs earlier. Every functional spec passed.
- **Verify:** all specs pass (139). If the timing ones still fail on an idle machine, look at `tests/e2e/frameloop.spec.ts` and the grab/throw velocity estimate.
