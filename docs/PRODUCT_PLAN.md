# LiveLab: Product Plan (teacher-first)

> Teach physics on camera with your bare hands. Record it, or go live.

This plan is written from the teacher's side of the camera. Each feature has a **priority** and a short **how**, which is the technical approach for Claude Code.

- **P0:** needed before real teachers use it
- **P1:** makes it genuinely good
- **P2:** delight and growth

---

## 1. Who we're designing for

| Persona | Situation | What they need most |
|---|---|---|
| **High-school physics teacher** | Records 5–15 min lessons for a flipped classroom or absent students. Not technical. Has a school laptop, sometimes a Chromebook. | Zero setup, reliable gestures, presets matching the curriculum, clean video in a format the school's platform accepts |
| **University TA / lecturer** | Live Zoom tutorials plus recorded explainers. | Virtual camera into Zoom, quick scene switching, accurate numbers and graphs |
| **Science YouTuber / tutor** | Short-form and long-form content. | Looks great, slow-mo replays, vertical 9:16 export, captions |
| **Student** (secondary user) | Watches the video, wants to try the experiment. | A link that opens the same scene to play with |

**Design principles**
1. **Teaching first.** Every feature should make a concept clearer for students, not just look cool.
2. **Few gestures, clearly confirmed.** A small vocabulary. Every gesture shows visible feedback, and anything destructive requires a short hold.
3. **Never lose a take.** Undo, reset scene, pause recording, and instant replay are all built in.
4. **Recorded vs private.** The canvas holds what students see. HTML holds what only the teacher sees (notes, controls). This split is core to the product.
5. **Private by default.** Everything runs locally, nothing is uploaded, and it works offline after the first load. This matters for schools.

---

## 2. The teacher's journey

```
 PREPARE (before)            PRESENT (while recording)            PUBLISH (after)
 ─────────────────           ─────────────────────────            ─────────────────
 pick a lesson template  →   countdown, record                →   trim, chapters
 build scenes / steps        gestures, draw, equip                captions (.srt)
 write speaker notes         time controls, replay                export MP4 / 9:16
 check camera + light        graphs, measure, annotate            student "play it" link
 rehearse                    next scene, undo, reset              auto quiz from transcript
```

---

## 3. Input: gestures, drawing, voice, remote

### 3.1 Gesture vocabulary
Keep it small. Every gesture needs a **~250 ms hold** before it triggers (except pinch-grab), plus an on-screen icon so it never fires by accident.

| Gesture | Action | Priority | Notes |
|---|---|---|---|
| 🤏 Pinch | Grab / press / select (exists) | done | |
| 🤏 Pinch & hold on empty space | Equip menu (exists) | done | |
| ✋ Open palm swipe | **Erase** strokes and objects the palm passes over | P1 | Palm = 4+ extended fingers; erase radius about the palm width; fade-out animation |
| ✊ Fist (hold) | **Pause time** (freeze physics). Open the hand to resume | P1 | Show "⏸ Paused" on canvas; good for "what happens next?" |
| 🤏🤏 Two-hand pinch on one object | **Stretch / rotate / resize** it (ramps, walls, boxes, spring length) | P1 | Distance between pinches sets scale, angle between them sets rotation |
| 🤏🤏 Two-hand pinch on empty space | **Zoom / pan the stage** | P2 | |
| ☝️ Point & hold 600 ms on an object | **Quick inspect**: show live numbers without opening the panel | P1 | Dismisses when the finger moves away |
| 👍 Thumbs up (hold) | **Release** the experiment (= ▶ Release) | P1 | |
| 👉 Flick (fast index-finger swipe through an object) | **Push** it without grabbing | P2 | Impulse proportional to finger speed |
| ✌️ Two fingers (hold) | **Next scene / step** (swipe ✌️ left = previous) | P1 | Pairs with Lesson mode |
| 🤙 "Call me" (thumb + pinky, hold) | **Instant replay** of the last 5 s in slow motion | P1 | |
| 🖐️ Show palm to camera for 1 s | **Gesture lock** on/off (talk with your hands without triggering anything) | P0 | Big lock icon while on. This is essential for natural teaching |

**How:** extend `analyze()` to output a `pose` per hand (`pinch`, `point`, `palm`, `fist`, `thumbsUp`, `peace`, `callMe`) from finger extension and curl (tip-to-wrist vs PIP-to-wrist ratios plus the thumb angle). Add a small state machine per hand with hold timers. Add `GESTURE_HOLD_MS` and per-gesture enable toggles in Settings. Mouse and keyboard fallbacks for every gesture (see 3.4).

### 3.2 Drawing (pinch-draw while in a draw tool)
| Tool | What it makes | Priority | How |
|---|---|---|---|
| ✏️ **Freehand solid** | Any curve becomes a solid track (half-pipes, loops, bumpy hills) | P1 | Smooth with Chaikin, simplify with Ramer–Douglas–Peucker (ε ≈ 4 px), then build a chain of thin static rectangles along the polyline |
| ⬛ **Closed shape to object** | Draw a closed loop and it becomes a dynamic object of that shape | P1 | Close the path when the end is within 30 px of the start; `Bodies.fromVertices` with `poly-decomp` for concave shapes; mass from area × density (editable afterwards) |
| 🔷 **Shape recognition** | A rough circle becomes a perfect **ball**, a rectangle a **box**, a triangle a **ramp**, a straight line a **wall** | P1 | $1 Unistroke Recognizer, or simple fits (circle: radius variance; rectangle: 4 corners plus right angles; triangle: 3 corners). A short "✨ snapped to ball" toast with an "undo snap" option |
| 🥤 **Container** | A U-shape or cup stays open and can be filled | P1 | Same as freehand solid; offer "Fill with: balls / water particles" |
| 🖍️ **Chalk** (no physics) | Notes, arrows, "F = ma", circles around things | P0 | Separate annotation layer drawn on the canvas (recorded); colours and thickness; fades or stays; clear-chalk button |
| ➡️ **Arrow** | Straight annotation arrows (forces, directions) | P1 | Chalk stroke snapped to a straight arrow if near-linear |
| 🧲 **Attach** | Draw from an object to a point to make a rope, rod or spring between them | P2 | Constraint type chosen from a mini menu after drawing |
| 🔦 **Laser pointer** | Index-finger trail that fades in 1 s, never permanent | P0 | Default when "point" is held while not in another tool |

Drawing toolbar (HTML, not recorded): Solid · Shape · Chalk · Arrow · Laser · Eraser · Colour · Thickness. It's also reachable from the equip menu under "✏️ Draw".

### 3.3 Voice commands (P1)
"Add a five kilogram box", "gravity Moon", "slow motion", "next scene", "undo", "start/stop recording", "reset".
**How:** Web Speech API (Chrome) is always-on only while a 🎙️ toggle is enabled. Pass the transcript to the existing `runCommand()` (extend the synonyms for numbers in words). Show a recognised-text chip on the HTML layer. Offline fallback: a Vosk WASM small model (P2).

### 3.4 Remote and keyboard (P0)
Teachers often stand back from the laptop.
- Keyboard map for everything: Space release, `Z` undo, `R` reset scene, `P` pause time, `→/←` next/previous scene, `S` slow-mo, `L` gesture lock, `F9` record.
- **Presentation clickers** (they send PageDown / PageUp, which maps to next/previous scene step).
- **Phone remote** (P2): scan a QR code and your phone becomes a remote with big buttons, plus speaker notes on the phone. WebRTC data channel, peer-to-peer, no server beyond signalling.

---

## 4. Teaching tools (what makes concepts click)

### 4.1 Time control (P0 to P1)
- **Pause / resume** (fist, `P`, button). P0.
- **Slow motion** at 0.5× / 0.25× / 0.1× (`S` cycles). P0. **How:** scale the physics step (`Engine.update(engine, STEP * speed)`) while keeping rendering at 60 fps.
- **Frame step** (`.` key) while paused. P1.
- **Instant replay:** keep a ring buffer of the last 10 s of body states (position, angle, velocity at 60 Hz). Replay the last N seconds in slow motion with a "REPLAY" badge, then return to live. P1.
- **Rewind scrubber:** drag a timeline to scrub through the buffer, then "resume from here". P2.

### 4.2 Visualising motion (P1)
- **Motion trails:** fading path line.
- **Strobe / multi-exposure:** ghost copies every 0.1 s. This is classic textbook imagery and the best way to show acceleration.
- **Live graphs** pinned beside the selected object: x–t, v–t, a–t, plus an **energy bar chart** (KE / PE / thermal) updating live. Graphs are drawn on the canvas (recorded). Pick which via the panel.
- **Velocity and acceleration vectors** (velocity exists; add acceleration plus a component breakdown x/y).
- **Free-body diagram mode:** arrows for gravity (mg), normal force, friction, tension and spring force on the selected object, labelled with magnitudes in N. **How:** gravity and spring forces are analytic. Get normal and friction from Matter collision pairs (contact normal × impulse / dt), smoothed.

### 4.3 Measurement (P1)
- **Ruler:** drag between two points and see the distance in m.
- **Protractor:** pinch three points to get an angle.
- **Stopwatch:** big on-canvas timer, started and stopped by gesture or key. Can auto-start on Release and auto-stop on the first collision ("time the drop").
- **Speed gate:** draw a gate line; it shows the speed of anything crossing it.
- **Grid / axes toggle** with metre scale and origin placement (scale bar exists).

### 4.4 Predict, then reveal (P1)
- **"What happens next?" pause card:** freezes the scene and shows a question with 2–4 options on the canvas (e.g. "Which lands first?"). The teacher asks, students think, then a thumbs up reveals.
- Works in recordings (the video pauses on the card) and live (students vote from their phones via a link, P2).

### 4.5 Precision and honesty (P0)
- Units toggle (SI / show working), significant-figures setting.
- "Physics check" preset tests run in CI (free fall equal landing, ramp a = g(sinθ − μcosθ), pendulum T, spring T, momentum conservation within 2%).
- A small "simulation" footnote on graphs, so students know it's modelled.

---

## 5. Equipment and experiments library

### 5.1 New equipment
| Area | Items | Priority |
|---|---|---|
| Mechanics | Pulley / Atwood machine, seesaw / lever (torque + fulcrum), cart on track, projectile launcher (angle + speed, trajectory preview), rope, rod, hinge, motor (constant torque), conveyor belt | P1 |
| Fluids | Water particles, buoyancy tank (objects float or sink by density), drag in water | P2 |
| Waves | Wave tank (1 or 2 point sources showing interference), standing-wave string, slinky (longitudinal), Doppler (moving source) | P1 |
| Optics | Light ray box, flat and curved mirrors, convex and concave lenses (thin-lens rays), prism (dispersion), drawn mirrors reflect rays | P1 |
| E&M | **Circuit builder** (drag battery, bulb, resistor, switch, wire; series vs parallel; ammeter and voltmeter; nodal analysis solver), magnets with field lines, charges with field lines and forces (Coulomb) | P1 |
| Thermal | Gas particles in a box (temperature slider sets speed; pressure gauge) | P2 |
| Space | Orbit sandbox (planet + moon, gravity ∝ 1/r²; draw a velocity to launch) | P2 |

### 5.2 Lesson templates (curriculum-aligned, P1)
Kinematics (constant velocity, free fall, projectile), Newton's laws (F = ma with carts, action–reaction collision), friction and inclines, work and energy (roller-coaster drawn track plus energy bars), momentum (elastic vs inelastic toggle), circular motion, SHM (pendulum vs spring), waves and sound, light and optics, circuits (Ohm, series, parallel). Each template is a **multi-scene lesson** with speaker notes and predict-reveal cards. Tag templates by curriculum (Ontario SPH3U/4U, AP Physics 1, IB, GCSE) as P2.

---

## 6. Prepare: building a lesson before recording

- **Scenes (Lesson mode, P0 to P1):** a lesson is a list of scenes; a scene is a saved setup (objects, gravity, air, caption, camera layout). Next / previous via ✌️, arrow keys or a clicker. Saved as JSON in `localStorage` / IndexedDB, with export and import of a `.livelab` file. P0 for save/load of a single scene; P1 for the multi-scene lesson.
- **Steps within a scene:** reveal things one at a time ("step 1: show the ramp, step 2: add the box, step 3: show forces"). P1.
- **Speaker notes / teleprompter:** a notes pane on the HTML layer (never recorded) that auto-switches with the scene. Optional scrolling teleprompter near the camera position at the top of the screen. P1.
- **Slides and images:** import a PDF or images as scene backgrounds or a side board (pdf.js). Teachers already have slides, so this is a key adoption path. P1.
- **Rehearse mode:** everything works but recording is disabled, with a "practice run" badge. P2.
- **Pre-flight check (P0):** before recording, a 5-second check: camera framing guide, light level warning ("too dark for hand tracking"), mic level meter, hand-tracking confidence indicator, free disk space estimate.

---

## 7. Present: while the camera is rolling

### 7.1 Recording controls (P0)
- **3-2-1 countdown** before recording starts.
- **Pause / resume recording** (the file continues seamlessly).
- Recording timer, red border or dot on the HTML layer (not in the video).
- **Undo** (`Z`, voice, or a ↶ button) covering the last action: add, remove, move, draw, property change. **How:** command pattern with snapshot diffs.
- **Reset scene** to its initial setup (key `R`). Needed constantly for redoing an experiment.
- Auto-save the recording in chunks to IndexedDB so a browser crash doesn't lose the take.

### 7.2 Camera and layout (P1)
- **Layouts:** *Full* (teacher full frame with physics over), *Board* (physics board fills the screen, teacher in a corner bubble), *Side-by-side*, *Teacher-only*. Switchable live with transitions.
- **Background:** blur, replace (chalkboard, lab, plain), or **remove** (teacher cut out in front of the physics). **How:** MediaPipe `ImageSegmenter` (selfie segmentation) at 30 fps.
- **Mirror toggle** (text and handedness) and left-handed mode.
- **Auto-framing:** keep the teacher centred and cropped when they move (face-box smoothing). P2.
- Lighting boost (brightness and contrast filter) for dark classrooms.

### 7.3 Visual polish (P1)
- Theme: dark lab / chalkboard / whiteboard / high-contrast.
- Big-text mode for projected classrooms, plus a colour-blind-safe palette.
- Hide or show the hand cursor in the recording. Cursor style: dot, ring, or a soft "glow hand".
- Zoom spotlight: pinch-hold plus spread to zoom the recording into a region (picture-in-picture spotlight).

### 7.4 Live class mode (P1 to P2)
- **Virtual camera for Zoom / Meet / Teams:** P1 is a documented OBS "Window Capture → Start Virtual Camera" guide in the app. P2 is a desktop app (Tauri) with a built-in virtual camera driver.
- **Student link (P2):** students open a link and see the live scene state (WebRTC data, not video), so it's crisp on any device; they can vote on predict cards.
- **Laser pointer and chalk sync** to the student view.

---

## 8. Publish: after recording

| Feature | Priority | How |
|---|---|---|
| **MP4 export** (school platforms and phones dislike WebM) | P0 | `mp4-muxer` + WebCodecs `VideoEncoder` in Chrome; ffmpeg.wasm fallback for transcoding |
| **Quality presets:** 720p, 1080p, plus **9:16 vertical** for Shorts/Reels/TikTok (reframes to teacher + action) | P1 | Separate render target size; layout engine re-places the HUD |
| **Trim** start and end, cut the countdown | P1 | Simple in-browser trimmer on the recorded blob |
| **Auto chapters** from scene changes and Release events ("0:00 Intro · 1:12 Free fall · 3:40 Ramp") | P1 | Log events with timestamps during the recording |
| **Captions:** live transcription to `.srt` file, plus optional burned-in subtitles | P1 | Web Speech API during recording (Chrome) with timestamps; Whisper WASM offline option (P2) |
| **Transcript + summary + quiz** generated from the captions and scene log | P2 | Optional and opt-in (sends text only to an LLM API); quiz exported for Google Forms or Kahoot |
| **Thumbnail** auto-picked from a high-action frame, with a title overlay | P2 | |
| **Student "play it yourself" link:** the exact scenes from the lesson open in a student view | P1 | Lesson JSON encoded in the URL, or a tiny share service |
| Upload to YouTube, Google Classroom or Drive | P2 | OAuth connectors |

---

## 9. Setup, settings and reliability

- **First-run tutorial (P0):** a 60-second interactive walkthrough that teaches pinch, grab, equip, gesture lock and release, with practice targets.
- **Settings (P0):** pinch sensitivity slider (maps to `PINCH_ON/OFF`), gesture hold time, enabling and disabling each gesture, units, theme, camera and mic picker, recording quality.
- **Performance mode (P0)** for Chromebooks: lower tracking resolution, 1 hand, 30 fps physics rendering, no segmentation.
- **Offline:** service worker caches the app, models and wasm after the first load.
- **Accessibility:** full keyboard control, screen-reader labels on the HTML layer, reduced-motion option.
- **Error recovery:** camera unplugged becomes mouse mode with a toast; tracking lost becomes the cursor fading and grabbed objects released gently.

---

## 10. Roadmap: phased build plan

> **For Claude Code:** YouTube/Drive upload and the Tauri desktop app listed below are **out of scope for this build** (future features).
> The phases below describe *priority and grouping* only. Build continuously through `TASKS.md` without stopping between phases. The exact build order and acceptance criteria live in `TASKS.md` and `docs/specs/`.


| Phase | Theme | Contents | Exit criteria |
|---|---|---|---|
| **0. Foundation** | Make it real | Vite + modules (`physics/`, `input/gestures/`, `render/`, `equipment/`, `presets/`, `commands/`, `record/`); Vitest physics-check tests; settings store; tune pinch with a real webcam | Same features as v1, tests green, 60 fps on a mid laptop |
| **1. Never lose a take (P0)** | Trust | Gesture lock, undo, reset scene, pause/slow-mo, countdown, pause recording, crash-safe chunks, MP4 export, pre-flight check, keyboard map + clicker, performance mode, first-run tutorial | A non-technical teacher records a 5-min lesson without help |
| **2. Draw anything** | Creativity | Chalk, laser, arrow, freehand solid, closed shape to object, shape recognition, containers, palm-swipe eraser, drawing toolbar | A teacher sketches a roller coaster and runs a ball on it |
| **3. Make it click** | Pedagogy | Trails, strobe, live graphs, energy bars, free-body diagrams, ruler, protractor, stopwatch, speed gate, predict-reveal cards, instant replay | Each kinematics/energy template uses at least 2 of these |
| **4. Lessons** | Prep | Scenes + steps, save/load `.livelab`, speaker notes / teleprompter, PDF and image import, 10 lesson templates, two-hand stretch/rotate, fist pause, thumbs-up release, ✌️ next | A full 4-scene lesson is built in < 10 min |
| **5. Look professional** | Polish | Layouts, background blur/replace/remove, themes, big-text, cursor styles, zoom spotlight, 9:16 export, trim, auto chapters, captions (.srt) | A YouTuber publishes a Short straight from LiveLab |
| **6. More science** | Breadth | Pulley, seesaw, projectile launcher, wave tank, optics bench, circuit builder, magnets and fields, voice commands | Covers a full grade-11 physics course |
| **7. Live and students** | Growth | OBS guide, phone remote, student play-it link, live student view + votes, transcript-based quiz, Classroom/YouTube upload, Tauri desktop app with virtual camera | Used live in a Zoom class with student voting |

Reliability features (Phase 1) come early in `TASKS.md` because they make every later feature testable and demo-safe.

---

## 11. Success metrics
- **Activation:** a teacher records their first video within 10 minutes of opening the app.
- **Retention:** records again within 14 days.
- **Quality signal:** median lesson length > 5 min; ≥ 3 objects or tools used per lesson.
- **Spread:** student play-it links opened per lesson; teachers sharing templates.
- **Reliability:** < 1% of recordings lost; hand-tracking false triggers < 1 per 5 minutes (measured with gesture lock off).
