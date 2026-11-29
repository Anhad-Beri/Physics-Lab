import { z } from 'zod';

/**
 * AI summary + quiz (spec 08 §5): opt-in, with the teacher's own Anthropic API key (Settings, stored
 * on this device only). Sends ONLY the take's transcript text and the scene titles to the Messages API.
 * Uses the official SDK in browser mode (`dangerouslyAllowBrowser` sends the
 * `anthropic-dangerous-direct-browser-access` header); tests inject `fetch`.
 */
export const DEFAULT_AI_MODEL = 'claude-sonnet-5-5';

/** What the model is asked to return (structured output; counts are checked by QuizSchema). */
export const QuizWireSchema = z.object({
  summary: z.string(),
  keyTerms: z.array(z.string()),
  quiz: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()),
      answerIndex: z.number().int(),
      explanation: z.string(),
    }),
  ),
});

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** The validated result: ≤ 120-word summary, 5 questions × 4 options, a valid answer index. */
export const QuizSchema = QuizWireSchema.extend({
  summary: z
    .string()
    .min(1)
    .refine((s) => words(s) <= 130, 'summary too long'),
  keyTerms: z.array(z.string().min(1)).max(20),
  quiz: z
    .array(
      z.object({
        question: z.string().min(1),
        options: z.array(z.string().min(1)).length(4),
        answerIndex: z.number().int().min(0).max(3),
        explanation: z.string(),
      }),
    )
    .length(5),
});
export type Quiz = z.infer<typeof QuizSchema>;

export interface QuizInput {
  title: string;
  transcript: string;
  sceneTitles: readonly string[];
}

export const SYSTEM_PROMPT =
  'You help a physics teacher turn a recorded lesson into study material for their students. ' +
  'Base everything on the transcript; keep the physics correct and use SI units. ' +
  'Write for the students who watched the lesson, in the language of the transcript.';

/** The user message: the lesson title, scene titles and transcript, nothing else. */
export function quizPrompt(i: QuizInput): string {
  return [
    `Lesson: ${i.title}`,
    `Scenes: ${i.sceneTitles.filter(Boolean).join(' · ') || '(none)'}`,
    '',
    'Transcript:',
    '<transcript>',
    i.transcript.trim(),
    '</transcript>',
    '',
    'Return: a summary of at most 120 words; 5–10 key terms; and exactly 5 multiple-choice questions, ' +
      'each with exactly 4 options, the 0-based index of the correct option, and a one-sentence explanation. ' +
      'Questions should check understanding of the physics shown, not memory of the wording.',
  ].join('\n');
}

/** Models that take the server-side refusal fallback (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set([
  'claude-sonnet-5-5',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-fable-5-1',
  'claude-fable-5-2',
]);

export class AiQuizError extends Error {
  constructor(
    message: string,
    readonly kind: 'key' | 'rate' | 'network' | 'refusal' | 'format' | 'api',
  ) {
    super(message);
  }
}

export interface GenerateOpts {
  apiKey: string;
  model?: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

/** Ask Claude for the summary + quiz. Throws AiQuizError with a teacher-readable message. */
export async function generateQuiz(input: QuizInput, o: GenerateOpts): Promise<Quiz> {
  if (!o.apiKey.trim()) throw new AiQuizError('Add your Anthropic API key in Settings → Integrations', 'key');
  if (!input.transcript.trim())
    throw new AiQuizError('This take has no transcript: record with captions on', 'format');
  const model = o.model?.trim() || DEFAULT_AI_MODEL;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
  const client = new Anthropic({
    apiKey: o.apiKey.trim(),
    dangerouslyAllowBrowser: true,
    maxRetries: 1,
    ...(o.fetch ? { fetch: o.fetch } : {}),
  });
  const fallback = FALLBACK_MODELS.has(model);
  let res;
  try {
    // create() (not parse()): a refusal has no JSON to parse, so check stop_reason first.
    res = await client.beta.messages.create(
      {
        model,
        max_tokens: 16000,
        ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        output_config: { effort: 'medium', format: betaZodOutputFormat(QuizWireSchema) },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: quizPrompt(input) }],
      },
      { signal: o.signal },
    );
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
      throw new AiQuizError('The API key was not accepted: check it in Settings → Integrations', 'key');
    if (e instanceof Anthropic.RateLimitError)
      throw new AiQuizError('Rate limited by the API: try again in a minute', 'rate');
    if (e instanceof Anthropic.NotFoundError || e instanceof Anthropic.BadRequestError)
      throw new AiQuizError(
        `The API refused the request (check the model id "${model}"): ${e.message}`,
        'api',
      );
    if (e instanceof Anthropic.APIConnectionError)
      throw new AiQuizError('Could not reach the Anthropic API: check your connection', 'network');
    if (e instanceof Anthropic.APIError) throw new AiQuizError(`API error ${e.status}: ${e.message}`, 'api');
    if (e instanceof AiQuizError) throw e;
    throw new AiQuizError('The answer was not in the expected format: try again', 'format');
  }
  if (res.stop_reason === 'refusal')
    throw new AiQuizError('The model declined to make a quiz from this transcript', 'refusal');
  if (res.stop_reason === 'max_tokens') throw new AiQuizError('The answer was cut off: try again', 'format');
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiQuizError('The answer was not in the expected format: try again', 'format');
  }
  const parsed = QuizSchema.safeParse(json);
  if (!parsed.success)
    throw new AiQuizError('The answer was not in the expected format: try again', 'format');
  return parsed.data;
}

// ---------- exports ----------

const LETTERS = ['A', 'B', 'C', 'D'];

export function quizToMarkdown(q: Quiz, title: string): string {
  const out = [`# ${title}`, '', '## Summary', '', q.summary.trim(), ''];
  if (q.keyTerms.length) out.push('## Key terms', '', ...q.keyTerms.map((t) => `- ${t}`), '');
  out.push('## Quiz', '');
  q.quiz.forEach((item, i) => {
    out.push(`${i + 1}. ${item.question}`);
    item.options.forEach((o, j) => out.push(`   ${LETTERS[j]}. ${o}`));
    out.push('', `   **Answer:** ${LETTERS[item.answerIndex]}. ${item.explanation}`, '');
  });
  return out.join('\n');
}

const csvCell = (s: string | number) => {
  const v = String(s);
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};

/** Kahoot / Google Forms import sheet: Question, 4 answers, time limit, correct answer (1-based). */
export function quizToCsv(q: Quiz, timeLimit = 30): string {
  const rows: (string | number)[][] = [
    ['Question', 'Answer 1', 'Answer 2', 'Answer 3', 'Answer 4', 'Time limit (sec)', 'Correct answer(s)'],
    ...q.quiz.map((item) => [item.question, ...item.options, timeLimit, item.answerIndex + 1]),
  ];
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A printable page: questions first, answers on a separate page. */
export function quizToHtml(q: Quiz, title: string): string {
  const qs = q.quiz
    .map(
      (item) =>
        `<li><p>${esc(item.question)}</p><ol type="A">${item.options.map((o) => `<li>${esc(o)}</li>`).join('')}</ol></li>`,
    )
    .join('');
  const ans = q.quiz
    .map((item) => `<li>${LETTERS[item.answerIndex]}: ${esc(item.explanation)}</li>`)
    .join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)} · quiz</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46em;margin:2em auto;padding:0 1em}
li{margin:.4em 0}.answers{page-break-before:always}@media print{button{display:none}}</style></head>
<body><h1>${esc(title)}</h1><h2>Summary</h2><p>${esc(q.summary)}</p>
${q.keyTerms.length ? `<h2>Key terms</h2><p>${q.keyTerms.map(esc).join(' · ')}</p>` : ''}
<h2>Quiz</h2><ol>${qs}</ol>
<section class="answers"><h2>Answers</h2><ol>${ans}</ol></section>
<button onclick="print()">Print</button></body></html>
`;
}
