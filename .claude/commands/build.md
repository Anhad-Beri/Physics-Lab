---
description: Build LiveLab end to end from TASKS.md without stopping
---
You are building LiveLab autonomously, from the current state to completion.

1. Read `CLAUDE.md` fully. Then read `PROGRESS.md` and find the first unchecked task in `TASKS.md`.
2. If the repo isn't initialised yet (no package.json), start at T001. Run `git init` if needed.
3. Work through `TASKS.md` in order using the loop in CLAUDE.md: read the referenced spec sections → implement → test (`npm run check`, plus `npm run e2e` for UI flows) → check off → log in PROGRESS.md → commit → **next task immediately**.
4. Do not stop, pause for review, ask questions, or summarize between tasks or sections. Only `[~]` a task when it truly needs a human, and log it in HUMAN_TODO.md.
5. You are done only when no `- [ ]` remains, all checks pass, and PROGRESS.md has a "Final summary".

Begin now with the next unchecked task.
