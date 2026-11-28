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
