import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { App } from '../app/App';
import { currentNotes, notesPanelOpen, setTeleprompter, teleprompter } from '../app/notesSetup';
import { stepIndex } from '../app/stepsSetup';

/** **bold**, *italic* → nodes (no HTML injection). */
function inline(s: string): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    out.push(t.startsWith('**') ? <strong>{t.slice(2, -2)}</strong> : <em>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/** Markdown-lite (spec 05 §5): # headings, - bullets, **bold**, *italic*, blank-line paragraphs. */
export function MdLite({ text }: { text: string }) {
  const blocks: ComponentChildren[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length)
      blocks.push(
        <ul>
          {bullets.map((b) => (
            <li>{inline(b)}</li>
          ))}
        </ul>,
      );
    bullets = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const b = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (b) {
      bullets.push(b[1]);
      continue;
    }
    flush();
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) blocks.push(h[1].length === 1 ? <h3>{inline(h[2])}</h3> : <h4>{inline(h[2])}</h4>);
    else if (line.trim()) blocks.push(<p>{inline(line)}</p>);
  }
  flush();
  return <>{blocks}</>;
}

function NotesBody() {
  const n = currentNotes.value;
  if (!n.scene && !n.step) return <p class="muted">No notes for this scene. Add them in 🗂 Lesson scenes.</p>;
  return (
    <>
      {n.scene && <MdLite text={n.scene} />}
      {n.step && (
        <div class="step-notes">
          <div class="muted small">
            Step {stepIndex.value + 1}
            {n.stepLabel ? ` · ${n.stepLabel}` : ''}
          </div>
          <MdLite text={n.step} />
        </div>
      )}
    </>
  );
}

/** Notes panel (bottom-left, large type). HTML: never recorded. */
export function NotesPanel({ app }: { app: App }) {
  if (!notesPanelOpen.value) return null;
  return (
    <aside class="notes-panel panel" aria-label="Speaker notes">
      <header>
        <strong>📝 Notes</strong>
        <span>
          <button
            type="button"
            class="icon"
            aria-label="Teleprompter"
            aria-pressed={teleprompter.value.on}
            onClick={() => app.commands.run('teleprompter')}
          >
            📜
          </button>
          <button
            type="button"
            class="icon"
            aria-label="Close notes"
            onClick={() => app.commands.run('notes')}
          >
            ✕
          </button>
        </span>
      </header>
      <div class="notes-body">
        <NotesBody />
      </div>
    </aside>
  );
}

/**
 * Teleprompter strip under the webcam (top-centre). Auto-scrolls at `speed` px/s, or follows steps.
 * Mirror flips it for teleprompter glass. HTML: never recorded.
 */
export function Teleprompter() {
  const tp = teleprompter.value;
  const ref = useRef<HTMLDivElement>(null);
  const step = stepIndex.value;
  useEffect(() => {
    if (!tp.on || tp.mode !== 'scroll' || tp.speed <= 0) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      const el = ref.current;
      if (el) {
        acc += ((now - last) / 1000) * tp.speed;
        const whole = Math.floor(acc);
        if (whole) {
          el.scrollTop += whole;
          acc -= whole;
        }
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tp.on, tp.mode, tp.speed]);
  useEffect(() => {
    if (tp.on && tp.mode === 'steps')
      ref.current?.querySelector('.step-notes')?.scrollIntoView({ block: 'start' });
  }, [tp.on, tp.mode, step]);
  if (!tp.on) return null;
  return (
    <div class={`teleprompter${tp.mirror ? ' mirror' : ''}`} role="region" aria-label="Teleprompter">
      <div class="tp-text" ref={ref}>
        <NotesBody />
      </div>
      <div class="tp-controls">
        <button
          type="button"
          class="icon"
          aria-label="Slower"
          onClick={() => setTeleprompter({ speed: Math.max(0, tp.speed - 10) })}
        >
          −
        </button>
        <span class="small" aria-label="Scroll speed">
          {tp.mode === 'steps' ? 'steps' : `${tp.speed}px/s`}
        </span>
        <button
          type="button"
          class="icon"
          aria-label="Faster"
          onClick={() => setTeleprompter({ speed: Math.min(200, tp.speed + 10) })}
        >
          +
        </button>
        <button
          type="button"
          class="icon"
          aria-label="Follow steps"
          aria-pressed={tp.mode === 'steps'}
          onClick={() => setTeleprompter({ mode: tp.mode === 'steps' ? 'scroll' : 'steps' })}
        >
          🪜
        </button>
        <button
          type="button"
          class="icon"
          aria-label="Mirror"
          aria-pressed={tp.mirror}
          onClick={() => setTeleprompter({ mirror: !tp.mirror })}
        >
          ⇋
        </button>
        <button
          type="button"
          class="icon"
          aria-label="Close teleprompter"
          onClick={() => setTeleprompter({ on: false })}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
