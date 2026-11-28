#!/usr/bin/env bash
# Stop hook: keeps Claude Code building until every task in TASKS.md is checked off.
#
# - Blocks stopping while "- [ ]" tasks remain and tells Claude which task is next.
# - Safety valve: if the number of open tasks hasn't changed after several blocked stops
#   in a row (6), it lets Claude stop so a human can look (prevents infinite loops).
# - Emergency stop: create the file .claude/STOP_NOW and Claude will be allowed to stop.

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" || exit 0
cat > /dev/null   # consume the hook input JSON (not needed)

[ -f .claude/STOP_NOW ] && exit 0
[ -f TASKS.md ] || exit 0

remaining=$(grep -c '^- \[ \]' TASKS.md || true)
remaining=${remaining:-0}
state_file=.claude/hooks/.stop_state

if [ "$remaining" -eq 0 ]; then
  rm -f "$state_file"
  exit 0
fi

prev=$(cat "$state_file" 2>/dev/null || echo "")
prev_remaining=${prev%%:*}
prev_count=${prev##*:}
count=0
if [ "$prev_remaining" = "$remaining" ] && [ -n "$prev_count" ]; then
  count=$((prev_count + 1))
fi
echo "$remaining:$count" > "$state_file"

if [ "$count" -ge 6 ]; then
  # No progress after 6 nudges: allow the stop so the human can check PROGRESS.md / HUMAN_TODO.md.
  # Reset the counter so the next /build session starts fresh.
  rm -f "$state_file"
  exit 0
fi

next=$(grep -m1 '^- \[ \]' TASKS.md | cut -c7-140 | sed 's/\\/\\\\/g; s/"/\\"/g; s/\t/ /g')

printf '{"decision":"block","reason":"%s tasks are still unchecked in TASKS.md, so you are not done. Do not stop, summarize or ask questions. Make sure PROGRESS.md is up to date, then continue immediately with the next task: %s. If a task truly needs a human (API key, physical webcam, missing toolchain), build what you can, mark it [~], log it in HUMAN_TODO.md and move on."}\n' "$remaining" "$next"
exit 0
