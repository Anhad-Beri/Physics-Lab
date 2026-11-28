# Spec 05: Lessons and preparation

## 1. Scenes and lessons
- Data: `SceneJSON` / `LessonJSON` (ARCHITECTURE §3), validated with zod, with a `version` field and migration functions.
- **Serializer:** every equipment type implements serialize/deserialize. Round-trip test: for every registry type, create → serialize → deserialize → serialize gives identical JSON.
- **Lesson sidebar** (HTML, left, collapsible): lesson title, a list of scene thumbnails (rendered at 160×90 from the scene, regenerated on change, debounced), drag to reorder, + new scene (blank / duplicate current / from template), delete (undoable), rename.
- **Navigation:** next/previous (→/←, PageDown/PageUp, peace gesture, phone remote). Applying a scene: serialize the current one into the lesson (autosave), clear the world, deserialize the next one, crossfade transition 300 ms (recorded). Scene changes emit `scene:change` (for chapters).
- **Reset scene (R):** reloads the scene from its saved initial state (`scene.initial`, captured when the scene was last saved in edit mode or loaded from a template), discarding runtime changes (undoable).

## 2. Edit mode vs present mode
- A toolbar toggle ✎ Edit / ▶ Present. In **Edit**, changes update `scene.initial` (the saved setup). In **Present**, changes are runtime only (reset restores the setup). Default: Edit until the first recording starts; recording switches to Present automatically. Badge in the HTML toolbar only.

## 3. Steps (reveal sequences within a scene)
- `Step = { id, label, actions: StepAction[] }`, with `StepAction` one of: `show(ids)`, `hide(ids)`, `release(ids?)`, `caption(title, text)`, `setWorld({ g?, air?, timeScale? })`, `tool(toggles)`, `card(cardId)`, `chalk(strokeIds show/hide)`, `camera(layout)`, `wait(ms)`.
- Next/previous advances steps first, then scenes. The step indicator "Step 2/5" is in the HTML toolbar (not recorded). Optional recorded dots in the corner (setting).
- **Step editor** (Edit mode, sidebar sub-panel): "Record step": the editor diffs the scene state when you press "Capture step" against the previous step (visibility, world settings, caption, tools) and generates actions. Plus manual action add/remove and drag to reorder.
- Things hidden by a future step are hidden at scene start (except in Edit mode, where they're shown ghosted at 30% alpha).

## 4. Persistence
- IndexedDB (`idb`): stores `lessons` (LessonJSON), `assets` (images by hash), `recordings` (spec 06), `settings`.
- **Autosave** every 10 s and on scene change/blur. A "Saved ✓" indicator in the toolbar.
- **Lesson library** dialog: list lessons (title, scenes, updated date, thumbnail), open, duplicate, delete, export.
- **Import/export** `.livelab` (JSON with embedded assets as data URLs, gzip via CompressionStream if available, otherwise plain JSON). Drag-and-drop a `.livelab` file onto the app to import.

## 5. Speaker notes and teleprompter (HTML only, never recorded)
- Notes per scene (and per step, optional) in a markdown-lite textarea in the sidebar.
- **Notes panel** (dockable bottom-left) shows the current scene/step notes in large type.
- **Teleprompter mode:** a narrow strip directly under the webcam position (top-centre of the window), auto-scrolling at an adjustable speed, or advancing with steps. Mirror option for teleprompter glass.

## 6. Slides and images
- Import PDF (pdfjs-dist; render each page at 1600 px wide to an image asset) or images (PNG/JPG/SVG).
- Options when importing: (a) **one scene per page** with the page as the **board** (stage background), (b) add as the board of the current scene only, (c) **side slides**: in the Side layout the slide shows on the left and physics on the right.
- Board fit: contain/cover; dim slider (so physics stays readable).

## 7. Rehearse mode
- Toggle in the lesson menu: everything works, the record button is disabled and replaced by "Practice run", a timer runs, and an HTML-only summary appears at the end: duration, scenes visited, steps.

## 8. Lesson templates (`lessons/templates/*.json`, 10 lessons)
Each template is a full LessonJSON with scenes, steps, captions, speaker notes (3–6 sentences per scene, written for a teacher) and at least one predict card. Every template has a test that loads it without errors and runs each scene for 3 s with no exceptions and no NaN positions.
1. **Kinematics:** constant velocity cart + strobe; free fall with strobe + v–t graph; projectile launcher with trajectory + R formula.
2. **Newton's laws:** cart + thruster (F = ma, vary mass); action–reaction collision of two carts; inertia (tablecloth-style: a box on a fast-moving platform).
3. **Friction and inclines:** block on a ramp, vary θ to find slip angle (tanθ = μ); materials comparison (ice vs rubber); FBD on.
4. **Work and energy:** drawn roller coaster track + energy bars; pendulum energy exchange; spring launcher.
5. **Momentum:** elastic vs inelastic (restitution 1 vs 0) with Σp readout; explosion (two carts pushed apart by a spring).
6. **Circular motion and orbits:** orbit sandbox (circular vs elliptical vs escape); pendulum as part of circular motion.
7. **Simple harmonic motion:** pendulum vs spring periods (vary L, m, k) with graphs.
8. **Waves and sound:** standing waves on a string; ripple tank interference; Doppler; voice sound rings.
9. **Light and optics:** reflection with mirrors; convex lens image formation with object arrow; prism dispersion; total internal reflection in a glass block.
10. **Circuits:** Ohm's law (vary V, R); series vs parallel bulbs (brightness); short circuit warning; meters.

## 9. Voice commands (T115)
- `VoiceSource` uses the Web Speech API (`SpeechRecognition`, continuous, interim results off, lang from settings). Active only while the 🎙️ toggle is on (HTML badge). Optional wake word "LiveLab …" (setting) to avoid triggering from lecture speech.
- Pass the transcript to `runCommand` after number-word normalization ("five kilogram box" → "5 kg box").
- Extra voice-only commands: "next", "previous", "pause", "resume", "slow motion", "replay", "undo", "reset", "start recording", "stop recording", "lock gestures", "show forces", "show graph".
- Recognized text shows as an HTML chip for 2 s. Unknown commands show "Didn't catch that".
- Feature-detect: hide the toggle where unsupported. Tests: the normalization + parser mapping is unit-tested; Web Speech is mocked.

## 10. Command parser (`commands/parser.ts`, ported + extended)
- Port the prototype's `runCommand` (synonyms, counts, units kg/g/V/Ω/°/m/N/m, gravity, air, vectors, presets, unknown → custom block) into a pure function `parse(text) → Command[]` plus an executor. Exhaustive unit tests (≥ 60 phrases).
- Extend the synonyms to every registry item via `EquipmentDef.synonyms`. Add commands: `graph <kind>`, `forces on/off`, `trails on/off`, `strobe on/off`, `slow motion [0.25]`, `pause`, `replay`, `next/previous`, `ask Q | A | *B`, `chalk <colour>`, `material <name>`, `layout <name>`, `theme <name>`, `record`, `stop`.
