# Spec 04: Teaching tools

All visuals here are drawn on the stage canvas (recorded) unless stated otherwise. They're toggleable per scene (`scene.tools`) and per object where noted.

## 1. Time control
- **Pause/resume:** `P`, fist gesture, toolbar ⏸, phone remote. HUD badge "⏸ PAUSED" (recorded).
- **Slow motion:** `S` cycles 1 → 0.5 → 0.25 → 0.1. HUD badge "🐢 0.25×". Physics step unchanged (accumulator × timeScale).
- **Frame step:** `.` while paused advances one step and shows "+1/60 s".
- Audio (sound rings) is not slowed (it's live input), but rings emitted during slow-mo expand at a speed scaled by timeScale (setting).

## 2. Replay buffer and instant replay (`teaching/replay.ts`)
- Ring buffer of the last 10 s at 60 Hz: for every dynamic body {id, x, y, angle}, plus custom-sim snapshots at 10 Hz for wave tank/gas (optional, skip if heavy). Memory budget < 20 MB.
- **Instant replay** (`Q`, callMe gesture, button): pauses the live sim and plays back the last N s (setting, default 4 s) at 0.25× with a "⟲ REPLAY 0.25×" badge (recorded), trails drawn from the buffer, then returns to the paused live state and shows "▶ resume" (or auto-resumes, setting).
- **Scrubber** (HTML, bottom of stage while paused): drag through the buffer; "Resume from here" restores body states (positions, angles, velocities from neighbouring samples) and truncates the future (undoable).

## 3. Motion trails and strobe
- **Trails:** per selected object (or all, toggle `T`): polyline of the last 3 s, fading alpha, colour from the object.
- **Strobe / multi-exposure:** ghost copies of the object every 0.1 s (configurable 0.05–0.5 s), max 30 ghosts, alpha 0.35, plus small time labels every 5th ghost ("0.5 s"). Toggle per object. Classic for showing acceleration (spacing grows) vs constant velocity (equal spacing).

## 4. Vectors
- Velocity (exists, yellow #ffcf5a): length 18 px per m/s, clamp 14–190 px.
- Acceleration (magenta #ff7eb6): from the smoothed finite difference of velocity (window 5 steps), length 12 px per m/s².
- **Components:** a toggle draws x and y components as dashed arrows with labels (vx, vy).
- Labels on the arrows when the object is selected: "v = 3.2 m/s".

## 5. Free-body diagrams (`teaching/fbd.ts`)
For the selected object (or all, toggle `F`): arrows from the centre of mass, length 6 px per N (auto-scale if > 200 px), with labels "mg = 19.6 N", "N = 17.0 N", "f = 3.4 N", "T = …", "F_s = …", "F_b = …", "F_air = …".
- Known forces (exact): gravity, spring, buoyancy, air drag, thruster, Coulomb, our surface friction (we compute it).
- **Normal force:** from the contact model (spec 01 §2), N along the contact normal. If unavailable, estimate from the measured acceleration: N_n = (m·a_measured − ΣF_known)·n, clamp ≥ 0, smoothed over 5 steps.
- **Tension** for ropes/rods/pendulum: from constraint correction impulses / dt (smoothed).
- Option "net force" arrow (dashed) = m·a.
- Test: block resting on a 30° ramp (μ high): N ≈ mg cos30° and f ≈ mg sin30° within 10%; hanging pendulum at rest: T ≈ mg within 5%.

## 6. Graphs (`teaching/graphs.ts`)
- A graph widget attaches to a thing: kinds `x–t`, `y–t`, `v–t`, `a–t`, `E–t` (KE, PE, total), plus `θ–t` for pendulums. Up to 3 graphs at a time.
- Placement: **pinned** (floats next to the object, avoiding overlap) or **docked** (right side of the stage, stacked). Size 320×180 px at stage scale (bigText: 420×240).
- Rolling 10 s window (setting 5–30 s), auto-scaled y axis with nice ticks, axis labels with units, a light grid, a current-value dot and label. Line colour per series. Pausing freezes the graph. Replay draws from buffer data.
- Sampling at 30 Hz from the fixed-step loop.
- Open from: properties panel "📈 Graphs", the `G` key (toggles x–t + v–t for the selection), command "graph velocity".
- Test: for free fall, the v–t series is linear with slope g ± 3%.

## 7. Energy bars (`teaching/energyBars.ts`)
- Bar chart widget for the selected object or "whole scene": KE, PE_gravity (from ground), PE_spring, and Thermal (= E_initial − current mechanical energy, ≥ 0; E_initial is captured at Release/grab-release). Total line on top. Units in J with values.
- Docked or pinned like graphs. Test: a pendulum with no air keeps total mechanical energy within 3% over 10 s.

## 8. Predict-then-reveal cards (`teaching/predictCard.ts`)
- Card = { question, options (2–4), answer index (optional), autoPause: true }.
- Create: properties of a scene (lesson editor), command `ask Which lands first? | 1 kg | 10 kg | Same time` (answer marked with `*`), or the "🗳 Ask" toolbar button (quick dialog).
- Show: pauses the simulation, dims the stage 30%, big card centred (recorded) with lettered options A–D, and a "think…" countdown ring (optional 5–30 s).
- Reveal: thumbsUp / Space / click → card shrinks to the corner, sim resumes; after the experiment ends (or on a second reveal), the correct answer highlights with ✔.
- Live mode: student vote tallies show as bars on the card (spec 08 §4).

## 9. Measurement tools (`teaching/measure.ts`, tool `measure:*`)
- **Ruler:** pinch-drag from A to B → a persistent ruler with distance in m (2 decimals) and tick marks every 0.1 m. Ends snap to object centres/edges within 12 px. Movable and deletable like things (they are lightweight things of type `ruler`).
- **Protractor:** press at a vertex, drag to ray 1, release, then tap ray 2 → shows the angle in degrees with an arc. Also snaps to ramp surfaces.
- **Stopwatch:** big on-stage display (mm:ss.cc). Manual start/stop/reset (buttons, `W` key, tap on it). **Auto mode:** start on Release, stop on the first collision of the selected object with the ground or a chosen thing. Records lap times.
- **Speed gate:** draw a short line, which becomes a gate. Each crossing records the speed (m/s) and time; shows the last 3 readings next to the gate. Two gates → shows Δt between gates and average speed.
- **Grid/axes:** toggle a 1 m grid (0.5 m minor) and axes with a draggable origin. Object positions in readouts become relative to the origin when axes are on.

## 10. Inspect
- `point` hold 600 ms on a thing (or hover with Alt) → a compact card next to it with the readout lines (same as the selection readout) for as long as the finger stays (+0.8 s).

## 11. Precision and honesty
- Settings: significant figures (2–4), units style (`3.2 m/s` vs `3.2 m·s⁻¹`), show formulas in readouts (on/off).
- Graphs and the FBD show a tiny "simulated" footnote (toggle in settings, default on).
- Scaled quantities (fields, orbit) always display "scaled for visibility".
