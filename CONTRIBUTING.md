# Contributing to LiveLab

## Setup
```bash
npm install
npm run models    # MediaPipe models + wasm into public/ (needed for camera mode and e2e)
npm run dev
```
Node 20+. Chromium for Playwright installs with `npx playwright install chromium`.

## Workflow
1. Read the relevant spec in `docs/specs/` and the module's neighbours before changing code.
2. Make the change with tests (see "Tests" below).
3. `npm run check` must pass (typecheck, ESLint, unit tests, physics validation). Run `npm run e2e` when you
   touch UI flows.
4. Commit with a conventional message: `feat(equipment): add inclined track [T999]`.
5. Record non-obvious decisions in `docs/DECISIONS.md` (date, decision, why, alternatives).

House rules:
- TypeScript strict, no `any` without a comment explaining why. Small focused files (< ~400 lines).
- **Recorded vs private:** anything drawn on the stage canvas is recorded; HTML UI never is. Don't draw
  private things (notes, dialogs) on the stage, and don't put things the audience must see in HTML.
- **One input model:** every interaction must work with mouse + keyboard as well as hands.
- **All mutations go through commands** that push undo history (`app.beforeMutate?.(label)`).
- **Numbers shown to students must be physically right.** If you show a value, test it.

## Tests
| Where | What | Runner |
| --- | --- | --- |
| `tests/unit/` | pure logic, UI helpers, registry audit | Vitest (Node environment) |
| `tests/physics/` | headless physics validation against textbook formulas | Vitest in Node (`npm run test:physics`) |
| `tests/gestures/` | gesture recognizer with recorded/synthetic hand frames | Vitest |
| `tests/e2e/` | the real app in Chromium with fake camera + mic; `window.__livelab` test API | Playwright |

Playwright projects: `chromium` (main), `timing` (fps / perf / throw speed, run alone), `recording` (encoder
specs, serial), `pwa` (against a production build). Filter by test title with `-g "…"`.

Visual snapshots live next to their specs in `tests/e2e/visual/*-snapshots/`. Update them deliberately with
`npx playwright test -g snapshot --update-snapshots=all`, look at every changed image, and say why in the
commit.

## Adding a piece of equipment
Every equipment type is **one module** implementing `EquipmentDef` (`src/core/types.ts`). Registering it is
enough: the radial menu, the command parser and voice (via `synonyms`), the properties panel (via `props`),
save/load (via `serialize`), undo and the share link pick it up without changes elsewhere.

### 1. Write the module
`src/equipment/weight.ts`:
```ts
import type { EquipmentDef } from '../core/types';
import { register } from './registry';
import {
  applyBase, applySurfaceProps, baseSerialize, circleBody, mainBody, makeThing, num, setMassKg,
} from './base';
import { readoutFor } from './readoutFor';

const def: EquipmentDef = {
  type: 'weight',                      // stable id, camelCase; saved in lesson files: never rename
  label: 'Hanging weight',
  icon: '⚖️',
  category: 'mechanics',               // which ring of the equip menu
  synonyms: ['weight', 'slotted mass', 'mass hanger'], // command bar + voice ("add a 2 kg weight")
  hint: 'A slotted mass. Hang it from a spring or a rope.',
  create(ctx, at, params) {
    const t = makeThing(ctx, 'weight', 'Weight', { mass: num(params?.mass, 0.5), color: '#c9a14a' });
    const b = circleBody(at.x, at.y, 18);          // stage px: 100 px = 1 m
    setMassKg(b, t.data.mass as number);           // always set mass in kg through this helper
    applySurfaceProps(b, 0.4, 0.2);                // friction, restitution: AFTER creating the body
    t.bodies.push(b);
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx, s) {
    const t = this.create(ctx, { x: s.x, y: s.y }, s.data);
    t.data = { ...s.data };
    return applyBase(t, s);                        // position, velocity, angle, frozen, name…
  },
  draw(g, t) {
    const b = mainBody(t)!;
    g.beginPath();
    g.arc(b.position.x, b.position.y, 18, 0, Math.PI * 2);
    g.fillStyle = t.data.color as string;
    g.fill();
  },
  props: [{ key: 'mass', label: 'Mass', unit: 'kg', kind: 'number', min: 0.05, max: 20, step: 0.05 }],
  getProp: (t, k) => t.data[k],
  setProp(t, k, v) {
    t.data[k] = v;
    if (k === 'mass') setMassKg(mainBody(t)!, v as number);
  },
  readout: (t, rc) => readoutFor(t, rc),          // m, v, KE, PE, p: the standard block
};

register(def);
```
A minimal, tested version of this pattern is the `dummy` type in `tests/unit/registry.test.ts`. Real
examples: `simple.ts` (a table of simple objects), `connectors.ts` (pendulum, spring), `speaker.ts`
(custom `step`), `links.ts` (things without bodies, `partAt` / `moveTo`).

### 2. Import it
Add `import './weight';` to `src/equipment/index.ts`.

### 3. Physics gotchas (learned the hard way)
- Units: 100 px = 1 m; Matter velocity is px per 1/60 s step, so m/s = |v| × 60 / 100.
- `Body.setStatic(true)` resets friction and restitution: set surface properties after, and restore them
  when unfreezing. Static surfaces use Matter friction 0; LiveLab applies its own Coulomb friction.
- Use the shared air-drag model; don't use `frictionAir` (it ignores mass).
- Springs are manual Hooke forces (k in N/m); pendulums are rigid constraints.
- Custom per-step simulation goes in `step(t, dt, ctx)` (before Matter) or `postStep` (after it).

### 4. Test it
- The **registry audit** (`tests/unit/registryAudit.test.ts`) runs automatically for every registered type:
  it checks the label, icon, category, synonyms (no clashes with other types), that the item is reachable in
  its menu ring, that every prop reads and accepts its own value, and that save → load → save gives the
  same JSON.
- Add a **physics validation test** in `tests/physics/` for anything with numbers (period, range, energy…)
  comparing against the textbook formula with a stated tolerance.
- If it has special interactions, add an e2e flow driven through `window.__livelab`.

## Adding a command, gesture or setting
- **Commands:** `app.commands.register({ name, label, keys?, run })` in the feature's `src/app/*Setup.ts`.
  Every command is reachable from the command palette, keyboard (via `keys`), voice and the phone remote.
- **Parser phrases:** extend `parse()` in `src/commands/parser.ts` and its unit tests (≥ 1 phrase per form);
  add a suggestion to `commandPhrases()` if it should autocomplete.
- **Gestures:** state machines live in `src/input/gestureRecognizer.ts`; every pose needs a hold, a progress
  ring and a setting to turn it off. Test with `FakeHandSource` frames (`tests/gestures/`).
- **Settings:** add the field to the zod schema in `src/core/settings.ts` (with a default, so old saved
  settings still load) and to the right tab in `src/ui/SettingsDialog.tsx`.
