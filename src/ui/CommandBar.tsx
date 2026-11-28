import { useEffect, useRef, useState } from 'preact/hooks';
import { synonymIndex } from '../equipment/registry';
import type { App } from '../app/App';

const RECENT_KEY = 'livelab.recentCommands';

function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 10) : [];
  } catch {
    return [];
  }
}

/** Suggestions: recent commands first, then equipment phrases that start with / contain the text. */
export function suggest(text: string, recent: string[], max = 6): string[] {
  const q = text.trim().toLowerCase();
  if (!q) return recent.slice(0, max);
  const words = q.split(/\s+/);
  const last = words[words.length - 1];
  const head = words.slice(0, -1).join(' ');
  const out: string[] = [];
  for (const r of recent) if (r.toLowerCase().startsWith(q) && r.toLowerCase() !== q) out.push(r);
  const phrases = synonymIndex().map((e) => e.phrase);
  const starts = phrases.filter((p) => p.startsWith(last) && p !== last);
  const contains = phrases.filter((p) => !p.startsWith(last) && p.includes(last));
  for (const p of [...starts.sort((a, b) => a.length - b.length), ...contains])
    out.push(head ? `${head} ${p}` : p);
  return [...new Set(out)].slice(0, max);
}

/** Bottom command bar: `/` focuses, Enter runs, ↑↓ choose a suggestion, Tab completes. */
export function CommandBar({ app }: { app: App }) {
  const [text, setText] = useState('');
  const [sel, setSel] = useState(-1);
  const [open, setOpen] = useState(false);
  const recent = useRef<string[]>(loadRecent());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    app.commands.register({
      name: 'commandBar',
      label: 'Focus the command bar',
      keys: ['/'],
      run: () => input.current?.focus(),
    });
    return () => window.removeEventListener('keydown', onKey);
  }, [app]);

  const list = open ? suggest(text, recent.current) : [];
  const submit = (value: string) => {
    const v = value.trim();
    if (!v) return;
    const ok = app.runText(v);
    if (ok) {
      recent.current = [v, ...recent.current.filter((r) => r !== v)].slice(0, 10);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(recent.current));
      } catch {}
      setText('');
    }
    setSel(-1);
    setOpen(false);
  };

  return (
    <div class="cmdbar">
      <span aria-hidden="true" class="cmd-icon">
        ⌘
      </span>
      <input
        ref={input}
        type="text"
        aria-label="Command"
        placeholder='Type a command: "add 3 balls", "gravity moon"…  ( / )'
        value={text}
        role="combobox"
        aria-expanded={list.length > 0}
        aria-controls="cmd-suggestions"
        aria-autocomplete="list"
        onInput={(e) => {
          setText((e.target as HTMLInputElement).value);
          setOpen(true);
          setSel(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && list.length) {
            e.preventDefault();
            setSel((s) => (s + 1) % list.length);
          } else if (e.key === 'ArrowUp' && list.length) {
            e.preventDefault();
            setSel((s) => (s <= 0 ? list.length - 1 : s - 1));
          } else if (e.key === 'Tab' && list.length) {
            e.preventDefault();
            setText(list[Math.max(0, sel)]);
            setSel(-1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            submit(sel >= 0 && list[sel] ? list[sel] : text);
          } else if (e.key === 'Escape') {
            setOpen(false);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {list.length > 0 && (
        <ul id="cmd-suggestions" class="suggestions" role="listbox">
          {list.map((s, i) => (
            <li
              role="option"
              aria-selected={i === sel}
              class={i === sel ? 'on' : ''}
              onMouseDown={(e) => {
                e.preventDefault();
                submit(s);
              }}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
