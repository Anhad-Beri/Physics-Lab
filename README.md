# LiveLab

Record physics lectures from your laptop webcam while interacting with on-screen physics using your bare hands.

> Full README is written in T135. See `CLAUDE.md` and `docs/` for now.

## Quick start
```bash
npm install
npm run models   # download MediaPipe models into public/
npm run dev      # http://localhost:5173
```

## Commit convention
[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary [Txxx]`,
e.g. `feat(gestures): fist hold toggles pause [T077]`. Types: `feat`, `fix`, `chore`, `test`, `docs`, `refactor`, `perf`.
