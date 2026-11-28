# Spec 09: Settings, onboarding and reliability

## 1. Settings (`core/settings.ts`, persisted in IndexedDB/localStorage, zod-validated, versioned)
| Group | Setting | Default |
|---|---|---|
| Hands | pinch sensitivity (PINCH_ON 0.18–0.40) | 0.28 |
| | gesture hold time multiplier (0.5–2×) | 1× |
| | enable each gesture (lock, fist, thumbsUp, peace, callMe, point-inspect, palm-erase, flick, two-hand) | all on (flick off) |
| | laser on point | on |
| | max hands (1/2) | 2 |
| | smoothing (low/med/high, One-Euro) | med |
| | palm-facing calibration sign | from onboarding |
| | left-handed mode (swaps default bubble corner and toolbar side) | off |
| Display | theme | dark lab |
| | big text | off |
| | colour-blind palette | off |
| | cursor style / show in recording | ring / on |
| | mirror camera | on |
| | show formulas in readouts / significant figures / units style | on / 3 / m/s |
| | "simulated" footnotes | on |
| Physics | default gravity, air default, auto-resume after replay, replay length | Earth, off, off, 4 s |
| Recording | default preset, captions on, burn-in captions, countdown length (0/3/5 s), audio input device, video input device | 720p, on, off, 3 s |
| Voice | voice commands, wake word, language | off, off, en-US |
| Live | PeerJS broker URL (blank = public) | blank |
| Integrations | Anthropic API key (masked), model id | blank, claude-sonnet-5-5 |
| Performance | performance mode (auto/on/off) | auto |
Settings dialog with tabs. Reset-to-defaults per tab. Export/import settings JSON.

## 2. Onboarding (first run, `ui/Onboarding.tsx`)
An interactive 6-step overlay (skippable, re-openable from Help):
1. Camera permission + framing ("step back so your hands are visible", live hand detection indicator).
2. **Pinch practice:** pinch the glowing ball and drop it in the target box (checks grab + release).
3. **Equip:** pinch-hold empty space → choose a box from the menu.
4. **Gesture lock:** show your palm to lock, again to unlock (calibrates the palm-facing sign).
5. **Pose gestures:** thumbs-up to release a frozen object; fist to pause and again to resume.
6. **Record button + shortcuts** (cheat sheet). Done → "Try an experiment" (opens the Experiments ring).
Mouse-only users get a shortened version (click, hold, keyboard shortcuts).

## 3. Preflight check (before each recording, `ui/Preflight.tsx`)
Live panel with green/yellow/red checks:
- **Framing:** a face is detected and centred-ish, and hands are visible when raised (shows the camera preview with a framing guide).
- **Light:** mean luma of a downscaled frame ≥ 70 (yellow 50–70, red < 50) → "Turn on a light / face a window"; offers the lighting boost.
- **Hand tracking:** detection confidence over the last 2 s when the hands are raised.
- **Mic:** level meter; red if silent for 3 s while speaking is prompted ("say something").
- **Storage:** free space estimate; yellow < 2 GB, red < 500 MB.
- **Output:** preset (720p/1080p/vertical), layout, captions on/off, countdown.
- "Start recording" is always allowed (warnings don't block). Skippable with "Don't show again" (setting).

## 4. Performance mode
- `auto` turns on when the average frame time > 20 ms for 3 s, or `navigator.hardwareConcurrency ≤ 4`, or a Chromebook UA.
- Effects: hand detection at 15 fps and 1 hand max (unless two-hand is needed), segmentation every other frame at a lower resolution or off, render at DPR 1, trails/strobe capped, wave tank grid cell 8 px, gas particles ≤ 120, recording preset 720p.
- Move hand detection to a **Web Worker** (ImageBitmap transfer, OffscreenCanvas) if the main-thread detection cost > 8 ms (measure; record the decision).

## 5. Offline / PWA
- vite-plugin-pwa: precache the app shell, wasm and models (models can be large; use runtime cache-first with a versioned cache name). Installable manifest (name LiveLab, icons generated from an SVG logo). An "Offline ready" toast the first time.

## 6. Error recovery and robustness
- Camera denied/unplugged → switch to mouse mode with a toast + a "Retry camera" button. Device change (`devicechange`) → re-enumerate.
- Tracking lost mid-grab → release with current velocity after 250 ms.
- Mic denied → sound rings and captions disabled with an explanation. Recording continues video-only (a warning in preflight).
- WebCodecs unsupported → WebM fallback (spec 06 §3).
- Model load failure → retry with backoff, then mouse mode + a "hand tracking unavailable" banner.
- Global error boundary: uncaught errors are logged into an in-memory ring buffer + "Copy diagnostics" in Help (user agent, settings, last 50 log lines). Never crash the frame loop: wrap each layer and equipment step in try/catch, disabling the offending thing after 3 errors with a toast.
- `beforeunload` warning while recording or with unsaved changes.

## 7. Accessibility
- All HTML controls are keyboard reachable, with visible focus rings, ARIA labels and roles on dialogs (focus trap), and a skip link.
- `prefers-reduced-motion`: disable the decorative animations (menu pop, crossfades shorter).
- Canvas content: the selection readout mirrors into an ARIA live region (polite) in the right panel.
- Contrast ≥ 4.5:1 for HTML text in all themes.

## 8. Docs inside the app
- `?`/Help menu: Cheat sheet (gestures with icons + keys), Quick start, OBS guide, Keyboard map, About/version, Copy diagnostics, Reset onboarding.
