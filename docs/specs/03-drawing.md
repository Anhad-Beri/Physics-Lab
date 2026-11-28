# Spec 03: Drawing

## 1. Stroke capture
- With a draw tool active, `press` starts a stroke, `move` appends points (only when > 3 px from the last point), `release` ends it. Mouse and hands behave identically.
- Live preview while drawing: smoothed polyline in the tool's colour (dashed for physical tools, solid for chalk).
- On release, process it: **Chaikin smoothing** (2 iterations) → **Ramer–Douglas–Peucker** (ε = 4 px for physical tools, 1.5 px for chalk) → convert per tool.
- Strokes shorter than 12 px total are treated as taps (tap on a thing = select it, even in draw mode).

## 2. Draw toolbar (HTML, not recorded)
Appears when a draw tool is active (and from the toolbar ✏️ button / equip menu "Draw" category):
`Solid · Shape · Chalk · Arrow · Laser · Container · Attach ▾ · Mirror pen · Barrier pen · Eraser | colour swatches (white, yellow #ffd166, cyan #7cf0c5, pink #ff7eb6, green #9be564, red #ff5d6c) | thickness 3/6/10 | chalk: stay / fade 8 s | Clear chalk`

## 3. Chalk and arrows (annotation layer, recorded, no physics)
- Stored in `scene.strokes`, drawn by the `strokes` layer with a soft chalk texture (slight jitter + alpha variance) in chalk theme, or clean lines in other themes.
- **Arrow:** if the stroke's straightness (endpoint distance / path length) > 0.9, snap it to a straight arrow with a head. Otherwise draw a curved arrow along the path with a head at the end.
- **Fade mode:** strokes fade out over 8 s then are removed (laser-like notes).
- Undoable. "Clear chalk" removes all strokes (undoable).

## 4. Laser pointer
- Laser tool, or the `point` pose when "laser on point" is enabled (setting, default on): a bright red/teal dot + trail of the last 0.8 s, fading. Never stored. Recorded.

## 5. Freehand solid (track)
- Open stroke → a static **track** thing: a chain of thin static rectangles (thickness 10 px) between consecutive simplified points, overlapping slightly at joints (add small circles at joints to avoid snagging). Surface μ prop (default 0.1) uses the custom friction model (spec 01 §2).
- Props: μ, thickness, colour, "make dynamic" (turns it into a rigid compound body, for drawn seesaws etc.).
- Test: a ball released at the top of a drawn U-shaped half-pipe oscillates and stays inside; a ball on a drawn slope rolls down.

## 6. Closed shape → object
- A stroke is **closed** when the end is within 30 px of the start (or the path self-closes): close the polygon.
- First run the **recognizer** (§7). If no recognized primitive applies: create a dynamic body via `Bodies.fromVertices` (poly-decomp for concave shapes; reject self-intersecting polygons with a toast "Try a simpler shape"). Mass = area_m² × areal density 5 kg/m² (editable), material plastic. It spawns `hover` (floating), like equipped objects.
- Very large shapes (> 3 m²) or thin slivers are refused with a hint.

## 7. Shape recognition (`drawing/recognizer.ts`)
Run on closed strokes and straight strokes when the Shape tool is active (and optionally in Solid mode: setting "auto-snap shapes", default on):
- **Line:** straightness > 0.95 → wall/platform (Solid) or arrow (Chalk).
- **Circle:** closed; the radius coefficient of variation < 0.12 and aspect ratio < 1.3 → **ball** with radius = mean radius (mass default 1 kg scaled by area relative to the default ball, rounded to a nice value).
- **Rectangle:** closed; RDP (ε = 8% of perimeter) gives 4 corners with angles within 90° ± 18° → **box** with that size and rotation.
- **Triangle:** closed; 3 corners → **ramp** whose angle is the triangle's smallest base angle measured against the horizontal base edge (if one edge is within 15° of horizontal), else a dynamic triangle object.
- **U / cup:** open stroke whose ends are both higher than its lowest point by > 60 px and whose x-extent > 80 px → **container**.
- Otherwise → freeform (§5/§6).
- After snapping, show a chip near the result: "✨ Snapped to ball · Undo snap", where undo keeps the raw freeform instead (one tap / `U` key). The chip is HTML (not recorded) and fades in 4 s.
- Tests: synthetic strokes (generated circles/rectangles/triangles with noise 0–6%, random rotation) are recognized correctly ≥ 95%; scribbles are not misrecognized as primitives ≥ 90%.

## 8. Container
- An open U/cup stroke → static polyline (like a track) flagged as a container. A context action "Fill with…" offers balls (10–30 of r 15) or water particles (spec 01 §5.8), which spawn inside the container's bounds above its lowest point.

## 9. Attach tool (rope / rod / spring)
- Choose type from a mini menu (toolbar dropdown or the equip "Draw" ring). Stroke from A to B: A and B resolve to the thing under each endpoint (a body point offset) or a fixed world point if empty. Creates a connector thing (spec 01 §5.3) with length = straight distance (rope/rod) or rest length = distance (spring).

## 10. Mirror pen and barrier pen
- **Mirror pen:** stroke → reflective polyline (optics, spec 01 §7) drawn silver.
- **Barrier pen:** only inside a wave tank; rasterizes the stroke (thickness 2 cells) into tank barrier cells. Outside a tank it acts like Solid.

## 11. Eraser
- Eraser tool (pinch-drag) or `palmSwipe` gesture: a circle of radius 40 px (tool) or palm width (gesture) sweeps the path. Removes strokes it touches, and things whose hit area it touches (excluding `locked` things). Particles are removed individually. One undo entry per sweep. Visual: a soft eraser circle and a dust puff where things vanish.
