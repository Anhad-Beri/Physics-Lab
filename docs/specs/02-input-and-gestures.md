# Spec 02: Input and gestures

## 1. Sources
| Source | Produces | Notes |
|---|---|---|
| `CameraHandSource` | up to 2 `HandFrame`s per video frame | MediaPipe HandLandmarker (VIDEO mode, numHands 2, GPU → CPU fallback). Mirror: x_stage = view.fromVideo(1 − x). Runs only when a new video frame exists. |
| `MouseSource` | 1 frame (`id: 'mouse'`) | button down → pinchRatio 0, up → 1. Right-click → `hold` immediately (opens menu). Touch → same as mouse. |
| `KeyboardSource` | `command` events | key map §6 |
| `ClickerSource` | `command` events | PageDown/PageUp/ArrowRight/ArrowLeft/B (blank) from presentation clickers |
| `VoiceSource` | `command(text)` events | spec 05 §9 / T115 |
| `PhoneRemoteSource` | `command` events | spec 08 §2 |
| `FakeHandSource` | scripted `HandFrame`s | tests (§7) |

**Hand matching:** match new detections to existing hand slots by nearest previous cursor (Hungarian is overkill; greedy nearest is fine for 2). A slot disappears after 250 ms without detection (grace period). On loss: release any grab gently (keep velocity), cancel holds.

**Smoothing:** cursor EMA α = 0.45 idle / 0.6 while grabbing; One-Euro filter optional (setting). Landmarks are smoothed with α = 0.5 for pose classification.

## 2. Hand features (`input/handPose.ts`)
Landmark indices: 0 wrist; thumb 1–4; index 5–8; middle 9–12; ring 13–16; pinky 17–20.
- `palm = dist(0, 9)` (scale reference).
- `pinchRatio = dist(4, 8) / palm`.
- Finger f ∈ {index, middle, ring, pinky} **extended** when `dist(tip, wrist) > 1.15 · dist(pip, wrist)` AND `dist(tip, mcp) > 0.55 · palm`; **curled** when `dist(tip, wrist) < 1.0 · dist(pip, wrist)`. In between = uncertain.
- **Thumb extended** when the angle between (2→4) and (0→5) > 35° and `dist(4, 5) > 0.5 · palm`. **Thumb up** when extended and `(y_4 < y_2 − 0.5 · palm)` (pointing up in stage coords).
- **Palm facing camera:** sign of z of cross(5 − 0, 17 − 0) combined with handedness (MediaPipe handedness label, flipped for the mirror). Calibrate the sign in onboarding (T038) and store it in settings.
- **Cursor** = lerp(pinch midpoint (4, 8), index tip 8, w) with w = clamp((pinchRatio − 0.35)/0.45, 0, 1).

## 3. Pose classification
Scores 0–1, take the best above 0.7, else `none`:
| Pose | Rule |
|---|---|
| `pinch` | pinchRatio < PINCH_ON (0.28 default; slider 0.18–0.40), released at > PINCH_OFF (= PINCH_ON + 0.14) |
| `point` | index extended; middle, ring, pinky curled; not pinching |
| `palm` | all 4 fingers extended + thumb extended |
| `fist` | all 4 fingers curled; thumb not extended; pinchRatio > 0.35 |
| `thumbsUp` | thumb up; all 4 fingers curled |
| `peace` | index + middle extended; ring + pinky curled; index–middle tip distance > 0.25 · palm |
| `callMe` | thumb + pinky extended; index, middle, ring curled |

## 4. Gesture state machine (`input/gestureRecognizer.ts`)
Per hand, priority from top:
1. **Gesture lock** (global): `palm` + palm facing camera + cursor movement < 40 px, held **1000 ms** → toggle lock. While locked: no events except lock toggle; a big 🔒 badge on the HUD (recorded, small, top-right corner of the stage) and a fading ring around the hand. A 1.2 s cooldown after toggling.
2. **Two-hand:** both hands pinching within 400 ms of each other → `twoHandStart` (with target = thing under the midpoint, or a thing under either pinch, else empty space); updates until either releases.
3. **Pinch flow** (from the prototype): `press` (pinch start) → `move` → `release`; `tap` if < 300 ms and moved < 18 px; `hold` if on empty space and still for 550 ms (moved < 28 px) → opens menu.
4. **Pose holds** (only when not pinching): a pose must be the classified pose in ≥ 80% of frames over its hold window, with cursor movement < 60 px:
   - `fist` 400 ms → `poseHold(fist)` → toggle pause
   - `thumbsUp` 400 ms → release / fire / reveal card
   - `peace` 400 ms → next step/scene; `peace` moving left > 250 px within 500 ms → previous
   - `callMe` 400 ms → instant replay
   - `point` 600 ms over a thing → `inspect`; `point` moving (laser setting on) → laser trail points
   - `palm` moving > 600 px/s (palm NOT facing camera, or any orientation with eraser enabled) → `palmSwipe` with the swept path → erase
   After any pose fires: 600 ms cooldown for that hand. Hold progress is shown as a ring with the pose icon next to the cursor.
5. **Flick:** index tip speed > 1500 px/s passing through a dynamic thing while in `point` → apply an impulse ∝ finger velocity (cap 12 m/s change) → `flick`.
6. **Dwell:** hovering over a menu item 900 ms → choose (prototype).

All thresholds live in `settings.gestures` and are adjustable. Each gesture can be disabled.

## 5. Interaction controller (`input/interaction.ts`)
- **HTML click-through:** on `press` from a camera hand, if `elementFromPoint(window coords)` is a button/input/select → click/focus it, consume the event. Hovering adds `.hand-hover`.
- **Routing order on press:** HTML → open menu → caption/card close hit → active tool (Grab by default) → equipment `onTap` (switches, fire buttons) → empty space (hold timer).
- **Tools:** `grab` (default), `draw:{solid|shape|chalk|arrow|laser|container|mirror|barrier}`, `erase`, `measure:{ruler|protractor|gate}`, `attach:{rope|rod|spring}`, `launch` (orbit velocity drag). The active tool shows in the toolbar and as a small icon next to the cursors. Escape → back to grab.
- **GrabTool** (from the prototype): constraint grab (stiffness 0.25, damping 0.05) for dynamic bodies, which throws on release; static/frozen bodies move by setPosition; anchors move constraint points; `hover` objects come alive on grab. Tap = select.
- **TwoHandTool:**
  - On a thing: scale = d_now/d_start, rotation = angle_now − angle_start. Ramps/walls/tracks: rotate + length; boxes/balls: resize (mass unchanged unless "scale mass with size" is on); pendulum: length; spring: rest length; lens/mirror: rotate + focal length via scale; magnet: rotate. Shows "×1.4 · 35°" live.
  - On empty space: zoom/pan the **view** (spotlight) 1×–3×, which is applied to recording output too; double-tap with two hands (or `0` key) resets.

## 6. Keyboard map (also listed in the in-app cheat sheet, `?` / `H`)
| Key | Action | Key | Action |
|---|---|---|---|
| Space | Release / fire / reveal | P | Pause/resume time |
| S | Cycle slow-mo 1→0.5→0.25→0.1 | . | Frame step (paused) |
| Z / Shift+Z | Undo / redo | R | Reset scene |
| → / ← / PageDown / PageUp | Next / previous step or scene | E | Equip menu at cursor |
| D | Draw tool cycle | C | Chalk | 
| X | Eraser | M | Measure ruler |
| L | Gesture lock | Q | Instant replay |
| G | Toggle graphs for selection | F | Toggle FBD |
| T | Trails | Del/Backspace | Delete selection |
| / | Focus command bar | F9 / Ctrl+R | Record / stop |
| B | Blank screen (clicker convention: hides stage, shows teacher only) | Esc | Close menu / deselect / grab tool |

## 7. Test fixtures (`tests/fixtures/hands.ts`)
`synthHand({ pose, at: Vec, scale = 1, rotation = 0, handedness = 'Right', facing = 'camera'|'away', noise = 0 }) → Vec3[21]`
- Build from a canonical open right hand (palm ≈ 120 px tall at scale 1, wrist at the origin, fingers up). Apply per-finger curl angles for each pose (extended 0°, curled ~160° spread over MCP/PIP/DIP). For pinch, place thumb tip 4 and index tip 8 within 0.15·palm. Mirror x for the left hand. Flip z for `facing: 'away'`.
- `FakeHandSource.play(frames: FakeHandSpec[][], fps = 30)` feeds sequences. Helpers: `pinchDrag(from, to, ms)`, `holdPose(pose, at, ms)`, `swipe(pose, from, to, ms)`, `twoHandStretch(center, d0, d1, angle0, angle1, ms)`.
- Gesture unit tests: each pose is classified correctly from fixtures (both hands, ±25° rotation, 3% noise); every gesture in §4 fires exactly once for its scripted sequence and never for the others (cross-confusion matrix test); lock blocks everything.
