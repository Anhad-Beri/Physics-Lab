# START HERE (for Anhad)

This folder is a ready-to-build Claude Code project for **LiveLab**. Claude Code will build the whole product from `TASKS.md` (135 tasks) without stopping between sections.

## 1. Set up (5 minutes)
```bash
# unzip, then:
cd livelab
git init && git add -A && git commit -m "chore: LiveLab build kit"
chmod +x .claude/hooks/keep-going.sh
node -v        # needs Node 20+
```
No API keys or extra toolchains are needed. It's a pure web app.

## 2. Start the build
```bash
claude
```
Then type:
```
/build
```
That's it. The `/build` command tells Claude Code to work through every task. The **Stop hook** (`.claude/hooks/keep-going.sh`) blocks it from stopping while unchecked tasks remain, and reminds it which task is next.

To avoid permission prompts on every edit, start it with `claude --permission-mode acceptEdits`. `.claude/settings.json` already pre-approves npm, git (except push), node and similar commands. Pushing to GitHub stays manual on purpose.

## 3. What to expect
- **It's a long build.** 135 tasks is many hours of work and a lot of usage. If you hit a usage limit or close the terminal, just run `claude` again and type `/build`. It resumes from `PROGRESS.md`.
- **It commits after every task**, so `git log` shows exactly what was built.
- **Things it can't do alone** (mainly tuning gestures with a real webcam) get marked `[~]` and listed in `HUMAN_TODO.md`. Check that file at the end.
- **Safety valve:** if it makes no progress after 6 nudges in a row, the hook lets it stop so you can look. **Emergency stop:** `touch .claude/STOP_NOW` (delete the file to allow the hook again), or press Esc / Ctrl+C.

## 4. While it builds
- Peek at progress: `cat PROGRESS.md`, `grep -c "\[x\]" TASKS.md`
- Try the app any time: `npm run dev` → http://localhost:5173 (camera needs localhost or https)
- The old single-file prototype is in `docs/prototype/index.html` for comparison.

## 5. After it finishes
1. Do the items in `HUMAN_TODO.md`.
2. Tune pinch sensitivity with your real webcam (Settings → Hands).
3. Deploy: `npm run build`, then drag `dist/` onto Netlify (or connect the repo).
4. Record the portfolio demo using `docs/DEMO.md`.
5. **Learn your codebase** before interviews: read `docs/ARCHITECTURE.md` and the physics gotchas in `CLAUDE.md`, and be ready to explain the custom friction model, the gesture state machine, the MNA circuit solver and the WebCodecs recording pipeline.

## Files
| File | Purpose |
|---|---|
| `CLAUDE.md` | Rules Claude Code follows (autonomous loop, stack, architecture, gotchas) |
| `TASKS.md` | Ordered build list, the source of truth |
| `PROGRESS.md` / `HUMAN_TODO.md` | Claude's log / things for you |
| `docs/PRODUCT_PLAN.md` | Product vision from the teacher's side |
| `docs/ARCHITECTURE.md` | Folders, modules, data schemas |
| `docs/specs/01–10` | Detailed specs with acceptance tests |
| `.claude/` | Settings, the keep-going hook, the `/build` command |
