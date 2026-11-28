# Spec 01: Physics and equipment

## 1. Units and world
- Stage: 1600 × 900 px = 16 m × 9 m. `PX_PER_M = 100`. Ground surface at y = 860 (a 40 px ground strip below it holds the HUD). Walls at x = 0 and x = 1600, ceiling at y = 0.
- Gravity presets: Earth 9.81, Moon 1.62, Mars 3.71, Jupiter 24.79, Zero-g 0, Custom. `engine.gravity.y = g / 10`.
- Speeds: m/s = |v_px_per_step| × 60 / 100. Height for PE is measured from the ground (y = 860) to the body's lowest point.
- Fixed step 1/60 s of sim time. `timeScale` ∈ {1, 0.5, 0.25, 0.1}. Pause stops stepping, frame-step advances exactly one step.
- Speed cap 45 px/step. Rescue bodies that leave the stage (outside 150 px margin): put them back above the ground at rest and show a toast.

## 2. Surface friction (custom Coulomb model)
Matter's built-in friction is unrealistically sticky, so:
- All **static surfaces** (ground, walls, ramps, tracks, platforms, containers) get Matter `friction = 0`, `frictionStatic = 0`, plus their own `mu` (μ).
- Track contacts every step (`collisionStart` + `collisionActive`): for each pair (dynamic body B, surface S) store the contact normal n (pointing out of S toward B), the contact point(s) and S.mu. Use μ_pair = min(μ_S, μ_B), where objects have μ from their material.
- Next `beforeUpdate`: compute the tangent t = perp(n). Relative tangential velocity at the contact point v_t (includes the angular term ω × r). Normal force estimate N = max(0, m·(g·(−n)) + m·a_n) where a_n is the measured normal acceleration (smoothed over 3 steps; at minimum the quasi-static term m·g·cosθ).
  - If |v_t| < μN·dt²/m (stopped) and the driving tangential force |F_t| ≤ μN: **static**, apply −F_t − m·v_t/dt² (hold).
  - Else **kinetic**: apply −sign(v_t)·μN along t.
  - Apply at the contact point (`Body.applyForce(b, contactPoint, f)`) so discs roll.
- Validation tests (§9): block on an incline, static hold, rolling disc.

## 3. Air drag
Custom quadratic drag, off by default (`air` toggle): per step, v ← v·(1 − f) with f = min(0.9, K·width_px·|v|·dt²/m), K = 4e-8. A feather (10 g, 80 px) reaches about 1 m/s terminal speed. A bowling ball barely changes.

## 4. Materials (`equipment/materials.ts`)
| Material | density ρ (kg/m³, for buoyancy) | restitution | μ | colour |
|---|---|---|---|---|
| rubber | 1100 | 0.85 | 0.9 | #e05a5a |
| wood | 600 | 0.35 | 0.5 | #c58b4c |
| steel | 7800 | 0.25 | 0.4 | #9aa4b2 |
| ice | 917 | 0.1 | 0.03 | #bfe9ff |
| foam | 50 | 0.2 | 0.7 | #f3e7a8 |
| plastic (default) | 950 | 0.5 | 0.35 | per item |

Objects have editable mass independent of size (teachers set mass directly). Material sets restitution, μ and ρ.

## 5. Equipment catalogue
Each entry is an `EquipmentDef` (ARCHITECTURE §2). "Readout" lines appear on the canvas next to the selected object and in the properties panel.

### 5.1 Objects (category: objects)
- **ball** (r 30, 1 kg, rubber), **box** (64×64, 2 kg, wood), **feather** (80×14, 10 g, custom drawing), **bowling** (r 38, 7 kg), extras drawn as emoji: apple 0.2 kg, basketball 0.6, tennis ball 0.06, rock 3, brick 2.5, egg 0.06, balloon 0.005. **custom** typed names become a labelled block (1 kg).
- Props: mass (list 0.005…100), material, bounciness (overrides), size (0.5×–3×), colour, freeze.
- Readout: m, v, KE = ½mv², PE = mgh, p = mv.
- States: `hover` (equipped, glowing; the first grab brings it alive), `frozen` (dashed outline; ▶ Release unfreezes and applies `launchV`).

### 5.2 Surfaces (category: mechanics / draw)
- **ramp**: static rectangle 420×18, angle 5–70°, μ 0–1. Readout: θ, μ, a = g(sinθ − μcosθ) (or "holds: tanθ ≤ μ").
- **wall / platform**: static segment. **track** (freehand solid, spec 03) and **container** are polylines of static segments.

### 5.3 Connectors
- **pendulum**: anchor + bob (r 26, 1 kg) + rigid constraint. Props: length 0.5–6 m, bob mass, start angle. Readout: L, T = 2π√(L/g) (small angle), v, energies.
- **spring**: anchor + block, Hooke force F = −k·Δx along the spring axis. Props: k (5–300 N/m), mass, rest length. Readout: k, T = 2π√(m/k), extension, PE_s = ½kx².
- **rope**: inextensible and slack-able. If distance > L: project positions back to L and remove the outward relative velocity, mass-weighted; nothing when slack. Draws as a sag curve when slack, straight when taut. Readout: tension (from the correction impulse / dt).
- **rod**: rigid constraint (stiffness 1), can push and pull.
- Springs, ropes and rods can connect object↔object or object↔fixed point (Attach tool, spec 03 §7).

### 5.4 Machines (category: mechanics)
- **pulley (Atwood)**: fixed wheel (r 30) + two hanging masses connected by an ideal rope over the wheel. Constraint: L1 + L2 = const (lengths from each mass's attach point to its tangent point). Solve as a custom constraint each step (positional correction + velocity correction along the rope directions). The wheel rotates visually in sync with rope speed. Props: m1, m2. Readout: a = (m1 − m2)g/(m1 + m2), tension T = 2m1m2g/(m1 + m2).
- **seesaw / lever**: dynamic plank (400×14) pinned at the fulcrum (point constraint). Objects placed on it create torque. Fulcrum position prop. Readout: Στ (N·m), with each object's torque listed (m·g·d, sign). Clicking "balance hint" shows where to put a mass to balance.
- **launcher**: cannon at a position with angle θ (0–90°) and speed v0 (1–20 m/s) props. Dashed trajectory preview (analytic, ignores air). Fire with a tap on the cannon, 👍 or the "Fire" button. Projectile = ball (mass prop). Readout: R = v0²·sin2θ/g (same height), H = v0²sin²θ/2g, t = 2v0 sinθ/g. Optional "strobe on fire".
- **cart**: low-friction cart (μ 0.01, wheels drawn) with a mass prop. **fan/thruster** attachment applies a constant force F (0–20 N) along the cart's direction. Readout: F, m, a = F/m (measured vs predicted).
- **motor wheel**: a disc pinned at its centre with constant torque τ or target angular speed ω. Objects touching it get dragged by surface friction.
- **conveyor**: static surface whose friction drives contacts toward the belt speed v_belt (use the §2 model with a moving reference: v_t relative to the belt).

### 5.5 Electricity (category: electricity), see §6
- **circuit board**: area on the stage with a snap grid (40 px) holding components: battery (V 1.5–24, polarity), resistor (R), bulb (R, P_max 60 W), switch (tap toggles), wire, ammeter, voltmeter. "simple circuit" preset = battery + switch + bulb in series.
- **magnet**: bar magnet (dipole, strength prop, draggable, rotatable via two-hand). Field lines plus an optional compass-needle grid. Two magnets attract/repel with a dipole–dipole force approximation (scaled for visibility; label "not to scale").
- **charge**: point charge q (−10…+10 μC display units), fixed or free. Coulomb force F = kq1q2/r² (scaled for visibility; readouts show physical values for the shown separation). Field lines (start at + charges, 16 per unit charge, RK4 integration) and an optional equipotential contour.

### 5.6 Waves and sound (category: waves)
- **wave tank**: a rectangular region (default 900×500 px) with a 2D scalar wave equation on a grid (cell 5 px), FDTD: u_next = 2u − u_prev + (c·dt/dx)²·∇²u, with c chosen so the CFL ≤ 0.5. Absorbing boundary (damping sponge layer, 12 cells). **Sources**: point sources with frequency f (0.5–5 Hz visual), amplitude, phase. **Barriers**: drawn with the barrier pen (cells become fixed u = 0). Templates: single source, two-source interference, double slit, single slit. Rendering: blue/white heatmap image via ImageData, scaled. Readout: λ = c/f.
- **string (standing waves)**: 1D string between two fixed ends (length 6 m), driver at one end with frequency f. Simulated with a 1D wave equation (200 points) + light damping. Readout: v, f_n = n·v/2L, "resonance!" badge when within 2% of f_n.
- **slinky**: 1D chain of 40 masses + springs (longitudinal), driven by hand (grab the end) or a driver; shades compressions and rarefactions.
- **doppler**: a moving source (speed v_s 0–1.5×v_sound slider) emitting wavefronts at f. Two observer markers show f' = f·v/(v ∓ v_s). Sonic boom cone appears when v_s > v.
- **sound waves (mic)**: rings from the teacher's mouth (FaceDetector), loudness = amplitude, pitch = spacing (prototype logic). Plus a **speaker** item: tone at f (100–2000 Hz) with an "audible" toggle (WebAudio oscillator, off by default, volume capped).

### 5.7 Light (category: light), see §7
- **ray box** (1–7 parallel rays, colour or white), **point source** (fan of rays), **flat mirror**, **curved mirror** (concave/convex, focal length f), **thin lens** (converging/diverging, f), **glass block** (n), **prism** (n with dispersion), **mirror pen** (draw reflective polylines), **object arrow** (for image formation).

### 5.8 Fluids and heat (category: fluids)
- **water tank**: region with fluid density ρ_f (water 1000, oil 900, salt water 1030, mercury 13600). Bodies inside get buoyant force F_b = (ρ_f/ρ_obj)·m·g·(A_sub/A) upward plus linear water drag (k = 3·m per second, scaled by A_sub/A). A_sub is computed by clipping the body polygon against the water surface. The surface is drawn with a gentle wave. Readout per object: F_b, submerged %, "floats/sinks".
- **water particles**: fills a container or region with N (≤ 200) small low-friction circles (r 6), coloured blue, no restitution, for a "pour" effect.
- **gas box**: a custom particle simulation (not Matter) of N (50–300) discs in a box with elastic collisions (spatial hash). Temperature slider sets the RMS speed; a movable piston (lid) sets volume. Readout: T, V, P (from wall impulses per time), PV/T ≈ const. Speed histogram mini-chart.

### 5.9 Space (category: space)
- **orbit sandbox**: a central body of mass M at a point. Satellites feel a = GM/r² toward it (custom force; global g is ignored inside sandbox scenes, set g = 0 automatically). Launch a satellite by pinch-dragging from a point (the drag vector = velocity, with an arrow preview). Trails always on. Readout: r, v, v_circ = √(GM/r), escape speed. Scaled units (GM chosen so the circular speed at 3 m is about 2 m/s; label "scaled").

## 6. Circuit solver (Modified Nodal Analysis)
- Nodes = connected terminal groups (union-find over wires and snapped terminals). Ground = the battery's negative terminal (or any node if no battery).
- Elements: resistor/bulb (G = 1/R), wire and ammeter (R = 1e-6 Ω), voltmeter (R = 1e9 Ω), open switch (removed), closed switch (wire), battery (voltage source, internal r 0.001 Ω).
- Build the MNA matrix and solve with Gaussian elimination with partial pivoting. Detect a singular matrix (floating parts) and treat those parts as zero current.
- **Short circuit:** if any battery current > 50 A, show a "⚠ short circuit" badge, cap the visual current, and the battery shows a warning glow.
- Bulb brightness = clamp(P/8 W, 0, 1). Blown when P > P_max (stays blown until the user taps "replace bulb").
- Charges animate along wires with speed ∝ I (cap 400 px/s); conventional current direction; electron-flow toggle.
- Meters display values to 2 decimal places. Readouts: I per branch, V across the selection, P.

## 7. Optics ray tracer
- 2D rays: origin, direction, wavelength (for dispersion), intensity. Max 24 interactions per ray, max length 3000 px.
- Flat mirror: reflection r = d − 2(d·n)n. Curved mirror: arc with radius R = 2f; reflect off the local normal.
- Thin lens (ideal): a ray hitting the lens at height h from the axis gets new slope such that, in the lens frame, θ_out = θ_in − h/f (paraxial thin-lens rule), which sends parallel rays through F.
- Glass block / prism: Snell's law n1 sinθ1 = n2 sinθ2 with total internal reflection. Dispersion: n(λ) = A + B/λ² (A = 1.5046, B = 0.0042 µm²); white light splits into 7 colours.
- Readouts for lens/mirror + object arrow: f, d_o, d_i (1/f = 1/d_o + 1/d_i), magnification m = −d_i/d_o, image arrow drawn (dashed if virtual).

## 8. Equip menu categories
The radial menu's first ring shows categories (Objects, Mechanics, Energy & Motion tools, Waves, Light, Electricity, Fluids, Space, Draw, Experiments). Choosing one opens a second ring with its items (+ ↩ back). The 6 most-used items (ball, box, ramp, pendulum, spring, draw) are pinned in a "Quick" slot on the first ring. Items: max 12 per ring; page with ▶ when more.

## 9. Physics validation suite (`tests/physics/*.test.ts`, run headless in Node)
Each test builds a scene with the real equipment modules, steps the world, and asserts:

| Test | Assertion | Tolerance |
|---|---|---|
| Free fall equal masses | 1 kg and 10 kg dropped from the same height land within 1 step of each other | exact ±1 step |
| Free fall time | t = √(2h/g) for h = 5 m | 3% |
| Air drag | feather terminal speed | 0.7–1.3 m/s |
| Air drag heavy | bowling ball 3 m drop time vs vacuum | within 5% |
| Incline kinetic | a = g(sinθ − μcosθ), θ = 30°, μ = 0.2 | 10% |
| Incline static | θ = 20°, μ = 0.5: displacement < 2 px over 2 s | – |
| Rolling disc | a = (2/3)·g·sinθ, θ = 20°, μ = 0.8 | 15% |
| Pendulum period | 10° amplitude, L = 2 m | 3% |
| Spring period | m = 1, k = 20 | 5% |
| Spring equilibrium | stretch = mg/k | 5% |
| Elastic collision | Σp conserved; KE conserved | 3%; 5% |
| Inelastic collision | restitution 0: common velocity = Σp/Σm | 5% |
| Projectile range | v0 = 8 m/s, 45°, no air | 3% |
| Atwood | a = (m1−m2)g/(m1+m2), m1 = 3, m2 = 1 | 5% |
| Lever balance | 2 kg at 1 m vs 1 kg at 2 m: \|α\| < 0.05 rad/s² | – |
| Buoyancy | wood (600) in water floats with 60% submerged | 10% |
| Orbit | circular launch at v_circ keeps r within 3% over 3 orbits | 3% |
| Circuit | series, parallel, bridge networks vs hand-solved values | 1e-6 |
| Wave tank | measured λ vs c/f | 5% |
| String | resonance at f_1, f_2, f_3 | 3% |
| Thin lens | 5 parallel rays converge within 3 px of F | – |
| Mirror | angle in = angle out | 0.5° |
| Coulomb | F(2r)/F(r) = 1/4 | 2% |
| Ramp friction model | ball does not stick on a 10° slope with μ = 0.3 (rolls) | – |
