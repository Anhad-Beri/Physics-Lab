import { useEffect, useRef, useState } from 'preact/hooks';
import type { App } from '../app/App';
import { askOpen } from '../app/cardSetup';
import { LETTERS } from '../teaching/predictCard';

const THINK = [0, 5, 10, 15, 20, 30];

/** 🗳 Ask quick dialog (spec 04 §8): HTML, never recorded. */
export function AskDialog({ app }: { app: App }) {
  const ref = useRef<HTMLDivElement>(null);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [answer, setAnswer] = useState<number | null>(null);
  const [think, setThink] = useState(0);
  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (!askOpen.value) return false;
      askOpen.value = false;
      return true;
    });
  }, [app]);
  useEffect(() => {
    if (askOpen.value) ref.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [askOpen.value]);
  if (!askOpen.value) return null;
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ok = question.trim().length > 0 && filled.length >= 2;
  const close = () => (askOpen.value = false);
  const submit = (e: Event) => {
    e.preventDefault();
    if (!ok) return;
    // Keep the chosen answer pointing at the same option once blanks are dropped.
    const kept = options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
    const correct = answer === null ? [] : [kept.findIndex((x) => x.i === answer)].filter((i) => i >= 0);
    app.commands.run('ask', {
      question,
      options: kept.map((x) => x.o),
      correct,
      thinkSeconds: think || undefined,
    });
    close();
    setQuestion('');
    setOptions(['', '', '', '']);
    setAnswer(null);
  };
  return (
    <div class="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="dialog ask-dialog" role="dialog" aria-modal="true" aria-label="Ask" ref={ref}>
        <form onSubmit={submit}>
          <header class="dialog-head">
            <h2>🗳 Ask the class</h2>
            <button type="button" onClick={close} aria-label="Close ask">
              ✕
            </button>
          </header>
          <label class="field">
            <span>Question</span>
            <input
              type="text"
              aria-label="Question"
              value={question}
              placeholder="Which lands first?"
              onInput={(e) => setQuestion((e.target as HTMLInputElement).value)}
            />
          </label>
          {options.map((o, i) => (
            <div class="row">
              <input
                type="radio"
                name="answer"
                aria-label={`Option ${LETTERS[i]} is correct`}
                checked={answer === i}
                onChange={() => setAnswer(i)}
              />
              <input
                type="text"
                aria-label={`Option ${LETTERS[i]}`}
                value={o}
                placeholder={i < 2 ? `Option ${LETTERS[i]}` : `Option ${LETTERS[i]} (optional)`}
                onInput={(e) => {
                  const next = [...options];
                  next[i] = (e.target as HTMLInputElement).value;
                  setOptions(next);
                }}
              />
            </div>
          ))}
          <label class="field">
            <span>Think time</span>
            <select
              aria-label="Think time"
              value={think}
              onChange={(e) => setThink(Number((e.target as HTMLSelectElement).value))}
            >
              {THINK.map((s) => (
                <option value={s}>{s ? `${s} s` : 'none'}</option>
              ))}
            </select>
          </label>
          <footer class="row">
            <button type="submit" class="primary" disabled={!ok}>
              Ask
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
