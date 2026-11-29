import type { App } from '../app/App';
import { aiQuizUi, quizInput } from '../app/aiQuizSetup';
import { settings } from '../core/settings';
import { quizToCsv, quizToHtml, quizToMarkdown } from '../integrations/aiQuiz';
import { slug } from '../recording/exportBundle';
import { downloadBlob } from './ReviewDialog';

const LETTERS = ['A', 'B', 'C', 'D'];

/** ✨ AI summary + quiz (spec 08 §5). Opt-in; says exactly what is sent. HTML only. */
export function AiQuizDialog({ app }: { app: App }) {
  const s = aiQuizUi.value;
  if (!s.open) return null;
  const input = quizInput(app);
  const wordCount = input.transcript.split(/\s+/).filter(Boolean).length;
  const hasKey = !!settings.value.integrations.anthropicKey.trim();
  const close = () => app.commands.run('aiQuizClose');
  const save = (text: string, type: string, ext: string) =>
    downloadBlob(new Blob([text], { type }), `${slug(input.title)}-quiz.${ext}`);
  const q = s.quiz;
  return (
    <div class="dialog-backdrop">
      <div class="dialog ai-quiz" role="dialog" aria-modal="true" aria-label="AI summary and quiz">
        <header class="dialog-head">
          <h2>✨ AI summary &amp; quiz</h2>
          <button type="button" onClick={close} aria-label="Close AI quiz">
            ✕
          </button>
        </header>
        <p class="help-note" data-testid="ai-privacy">
          Uses your own Anthropic API key and sends the transcript text ({wordCount} words) and scene titles
          to Anthropic. No video, audio or other data is sent.
        </p>
        {!hasKey && (
          <p>
            Add your API key in{' '}
            <button type="button" class="linkish" onClick={() => app.commands.run('settings')}>
              Settings → Integrations
            </button>{' '}
            first.
          </p>
        )}
        {!wordCount && <p>This take has no transcript: record with captions on to make a quiz.</p>}
        {s.status === 'working' && <p role="status">Writing the summary and quiz…</p>}
        {s.status === 'error' && (
          <p class="help-note" role="alert">
            {s.error}
          </p>
        )}
        {q && (
          <div class="ai-result" data-testid="ai-result">
            <h3>Summary</h3>
            <p>{q.summary}</p>
            {q.keyTerms.length > 0 && <p class="muted">Key terms: {q.keyTerms.join(' · ')}</p>}
            <h3>Quiz</h3>
            <ol>
              {q.quiz.map((item, i) => (
                <li key={i}>
                  {item.question}
                  <ol type="A">
                    {item.options.map((o, j) => (
                      <li key={j} class={j === item.answerIndex ? 'correct' : ''}>
                        {o}
                        {j === item.answerIndex ? ' ✔' : ''}
                      </li>
                    ))}
                  </ol>
                  <p class="muted small">
                    {LETTERS[item.answerIndex]}: {item.explanation}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        )}
        <footer class="dialog-foot">
          {q && (
            <>
              <button
                type="button"
                onClick={() => save(quizToMarkdown(q, input.title), 'text/markdown', 'md')}
              >
                ⬇ Markdown
              </button>
              <button type="button" onClick={() => save(quizToCsv(q), 'text/csv', 'csv')}>
                ⬇ CSV (Kahoot / Forms)
              </button>
              <button type="button" onClick={() => save(quizToHtml(q, input.title), 'text/html', 'html')}>
                ⬇ Printable page
              </button>
            </>
          )}
          <span class="spacer" />
          <button
            type="button"
            class="primary"
            disabled={!hasKey || !wordCount || s.status === 'working'}
            onClick={() => app.commands.run('aiQuizGenerate')}
          >
            {q ? 'Make again' : 'Make summary & quiz'}
          </button>
        </footer>
      </div>
    </div>
  );
}
