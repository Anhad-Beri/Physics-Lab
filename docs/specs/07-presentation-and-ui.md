# Spec 07: Presentation, layout and UI

## 1. Layouts (`render/compositor.ts`)
The compositor draws the output frame (recording/live) and the window preview from the same layout description. Switch with the toolbar layout menu, `layout <name>` command or a step action; animated transition 400 ms (ease-in-out) between layouts (recorded).
| Layout | Description |
|---|---|
| **full** (default) | Camera fills the frame (mirrored), the stage is overlaid 1:1 on top. Physics happens "in the room". |
| **board** | The stage fills the frame with the theme background or board image. The teacher is in a circular/rounded bubble (bottom-right, 22% height, draggable position preset: 4 corners) cut out with segmentation if enabled. |
| **side** | Left 40%: the teacher (camera cover-cropped to the face/torso), right 60%: the stage (or slide left / stage right when the scene has `board` in side mode). |
| **teacher** | Camera only (for intros/outros). Stage hidden; chalk still visible. |
| **vertical** | 9:16: top 40% teacher (face-centred crop), bottom 60% the stage cropped/zoomed around the "action region" (bounding box of moving objects + selection, smoothed, min 6 m wide). |
- The **B** key (blank) switches to `teacher` temporarily.

## 2. Camera processing
- **Mirror** toggle (default on for the preview and recording, so the teacher's right is on screen right as in a mirror; off for text/whiteboards held up to the camera).
- **Background modes** (`render/segmentation.ts`, MediaPipe ImageSegmenter selfie model, 256×256, every frame or every other frame in performance mode):
  - `camera`: raw
  - `blur`: blur the background (canvas filter blur 12 px on the background-only composite)
  - `replace`: theme image or uploaded image behind the person
  - `remove`: the person over the stage/theme (makes `board` + bubble look clean)
  - Mask edge: feather 3 px, temporal smoothing (blend 0.6 with the previous mask).
- **Lighting boost:** brightness/contrast/saturation sliders (canvas filter) for dark rooms; "auto" sets brightness from mean luma (target 120).
- **Auto-framing** (setting, off by default): FaceDetector box → smoothed crop window (critically damped spring) so the teacher stays centred in teacher-only/side/vertical layouts.
- **Zoom spotlight:** two-hand pinch on empty space (spec 02 §5) or the `+`/`-` keys zoom the stage view toward a point, up to 3×. Applies to the recording. The `0` key resets.

## 3. Themes (`render/themes.ts`)
Design tokens: `bg`, `grid`, `ground`, `text`, `muted`, `accent` (#7cf0c5), `accent2` (#ffcf5a), `danger`, `objectPalette[]`, `chalkStyle` (textured/clean), `font`.
- **Dark lab** (default): deep navy gradient, faint grid.
- **Chalkboard:** green-black board texture (procedural noise), textured chalk, white/yellow lines.
- **Whiteboard:** off-white, marker-style strokes, dark text (adjust contrast for all overlays).
- **High contrast:** black/white/yellow, thick lines.
- **Big text** setting: all canvas text and widgets ×1.35, arrows thicker (for projected classrooms).
- **Colour-blind safe** palette (Okabe–Ito) for objects, graphs and vectors.

## 4. Cursors
Styles: ring (default), dot, glow hand (soft hand silhouette from the landmarks), hidden. **Show cursor in recording** toggle (default on). The pinch state fills the ring. Hold/dwell progress rings and pose icons sit next to the cursor (spec 02 §4).

## 5. HUD (recorded, `render/layers/hud.ts`)
The floor strip holds: bottom-left `g = 9.81 m/s² · Earth`, the air state, Σp when enabled; bottom-right the 1 m scale bar. Top-centre: the caption card (title + text, tap ✕ to dismiss). Top-right: state badges (⏸ PAUSED, 🐢 0.25×, ⟲ REPLAY, 🔒 locked, ⚠ short circuit). All of these respect big text and theme.

## 6. HTML UI (Preact, `src/ui/`; never recorded)
Layout around the letterboxed stage:
- **Top toolbar:** ＋ Equip · 🧪 Experiments · ✏️ Draw ▾ · 📏 Measure ▾ · 🧰 Teaching tools ▾ (trails, strobe, vectors, accel, FBD, graphs, energy, grid) · 🌍 gravity ▾ · 💨 Air · ⏸ / 🐢 / ⟲ time controls · ↶ ↷ undo/redo · ⟳ reset · 🗳 Ask · layout ▾ · ● Record (+ timer) · ⚙ Settings · ? Help. On narrow windows it collapses into overflow menus. Every control has a tooltip with its shortcut.
- **Left sidebar:** lessons/scenes/steps/notes (spec 05). Collapsible (`[`).
- **Right panel:** properties of the selection (PropDef-driven; steppers for numbers, selects, toggles, colour swatches, plus buttons for 📈 graphs, strobe, FBD, freeze, delete), live readout block.
- **Bottom:** command bar (`/` to focus), with autocomplete suggestions from the registry and recent commands.
- **Dialogs:** Settings, Preflight, Review, Trim, Export, Lesson library, Import PDF, Share/Live, OBS guide, Cheat sheet, Onboarding, Recover recording.
- **Toasts:** bottom-centre, 3.2 s, max 3 stacked.
- **Snap chip / voice chip** near the relevant spot.
- Hand click-through works on all of them (`.hand-hover` styling: brighter background + accent border).
- Styling: CSS variables matching theme tokens, rounded 10–14 px, glassy panels (backdrop blur), system font stack, 14 px base (16 px in big-text).

## 7. Visual quality bar
- Objects have subtle gradients and shadows (a soft drop shadow toward the floor), smooth anti-aliased lines, consistent 2 px outlines.
- Animations: menu pop (160 ms ease-out), selection pulse, spawn "pop" (scale 0.8 → 1, 150 ms), erase dust puff, scene crossfade.
- 60 fps target. Never block the frame loop (heavy work like PDF render, thumbnails and export goes in async tasks/workers).
