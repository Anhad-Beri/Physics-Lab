# Decision log

Format: date · decision · why · alternatives considered.

## 2026-11-28 · TypeScript 6.0 instead of 7.x
- **Why:** `typescript-eslint` 8.x peers on `typescript <6.1`; TS 7 (native port) breaks the lint toolchain.
- **Alternatives:** TS 7 with lint disabled for type-aware rules (rejected: lint is part of `npm run check`).

## 2026-11-28 · `@types/matter-js` pinned to 0.19.8
- **Why:** runtime is locked to `matter-js@0.19.0`; 0.20 types describe APIs that 0.19 lacks.

## 2026-11-28 · Work on a `build` branch
- **Why:** the repo's default branch should not receive the autonomous build directly; the human can merge `build` when happy.

## 2026-11-28 · ESLint flat config (`eslint.config.js`) instead of `.eslintrc.cjs`
- **Why:** ESLint 10 only supports flat config. ARCHITECTURE §1 listed `.eslintrc.cjs` from an older plan.

## 2026-11-28 · Physical inertia for dynamic bodies
- **Decision:** `world.addBody` divides Matter's inertia by 4 once per body (`physicalInertia`).
- **Why:** Matter scales polygon inertia ×4 (`Body._inertiaScale`) for stability; discs then roll with a = g·sinθ/3 instead of 2/3·g·sinθ. Teaching numbers must be right.
- **Trade-off:** slightly less stable tall stacks. Alternatives: keep ×4 (wrong physics), per-type opt-in (easy to forget).

## 2026-11-28 · Friction application points
- **Decision:** circles use one exact contact under the centre with rotational effective mass; polygons resting on a face (2+ contact points) are held/slid as a whole at the centre (k = 1/m); single-point polygon contacts use the contact point with rotational effective mass.
- **Why:** treating two face points independently with rotation under-holds a box (the normal contacts block that rotation) and it creeps.

## 2026-11-28 · Restore circle spin after the solver
- **Decision:** for circles touching only static surfaces, ω after the step is set to the value predicted from the step's torques.
- **Why:** Matter circles are polygons; each vertex contact is an inelastic impact that drains ~25% of spin in 0.5 s even with 64 sides, so rolling acceleration came out 20% low.
