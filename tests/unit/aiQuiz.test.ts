import { describe, it, expect } from 'vitest';
import {
  AiQuizError,
  generateQuiz,
  quizPrompt,
  quizToCsv,
  quizToHtml,
  quizToMarkdown,
  type Quiz,
} from '../../src/integrations/aiQuiz';

const QUIZ: Quiz = {
  summary: 'A 1 kg and a 10 kg ball fall together because g does not depend on mass.',
  keyTerms: ['gravity', 'free fall', 'air resistance'],
  quiz: Array.from({ length: 5 }, (_, i) => ({
    question: `Q${i + 1}: Which lands first, "heavy" or light?`,
    options: ['1 kg', '10 kg', 'Same time', 'It depends, on air'],
    answerIndex: 2,
    explanation: 'Without air, every mass falls at g = 9.8 m/s².',
  })),
};

const input = {
  title: 'Free fall',
  transcript: 'Watch the two balls. They hit the ground at the same time.',
  sceneTitles: ['Drop test', 'With air'],
};

function message(content: unknown, stop_reason = 'end_turn') {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text: typeof content === 'string' ? content : JSON.stringify(content) }],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 200 },
  };
}

/** A fetch stand-in: records the request, answers with `body` and `status`. */
function mockFetch(body: unknown, status = 200) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? '{}')),
    });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'request-id': 'req_test' },
    });
  }) as typeof fetch;
  return { f, calls };
}

describe('AI summary + quiz (spec 08 §5, mocked)', () => {
  it('sends only the transcript and scene titles with the browser-access header; parses the quiz', async () => {
    const m = mockFetch(message(QUIZ));
    const q = await generateQuiz(input, { apiKey: 'sk-ant-test', fetch: m.f });
    expect(q.quiz).toHaveLength(5);
    expect(q.summary).toContain('fall together');
    expect(m.calls).toHaveLength(1);
    const c = m.calls[0];
    expect(c.url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    // The SDK sends the key as an auth header (never in the body).
    expect(c.headers.get('x-api-key') ?? c.headers.get('authorization')).toMatch(/sk-ant-test$/);
    expect(c.headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(c.body.model).toBe('claude-sonnet-5-5');
    expect(c.body.fallbacks).toBe('default');
    expect((c.body.output_config as { format: { type: string } }).format.type).toBe('json_schema');
    const sent = JSON.stringify(c.body);
    expect(sent).toContain('Watch the two balls');
    expect(sent).toContain('Drop test');
    expect(sent).not.toContain('sk-ant-test');
    expect(quizPrompt(input)).toContain('exactly 5 multiple-choice questions');
  });

  it('a custom model id is used; unknown models get no fallback chain', async () => {
    const m = mockFetch(message(QUIZ));
    await generateQuiz(input, { apiKey: 'k', model: 'claude-haiku-5-5', fetch: m.f });
    expect(m.calls[0].body.model).toBe('claude-haiku-5-5');
    expect(m.calls[0].body.fallbacks).toBeUndefined();
  });

  it('missing key / transcript, bad key, refusal and malformed answers give readable errors', async () => {
    await expect(generateQuiz(input, { apiKey: '' })).rejects.toMatchObject({ kind: 'key' });
    await expect(generateQuiz({ ...input, transcript: ' ' }, { apiKey: 'k' })).rejects.toMatchObject({
      kind: 'format',
    });
    const bad = mockFetch(
      { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
      401,
    );
    await expect(generateQuiz(input, { apiKey: 'k', fetch: bad.f })).rejects.toMatchObject({ kind: 'key' });
    const refused = mockFetch(message('', 'refusal'));
    await expect(generateQuiz(input, { apiKey: 'k', fetch: refused.f })).rejects.toMatchObject({
      kind: 'refusal',
    });
    const short = mockFetch(message({ ...QUIZ, quiz: QUIZ.quiz.slice(0, 3) }));
    await expect(generateQuiz(input, { apiKey: 'k', fetch: short.f })).rejects.toBeInstanceOf(AiQuizError);
    const threeOptions = mockFetch(
      message({ ...QUIZ, quiz: QUIZ.quiz.map((x) => ({ ...x, options: x.options.slice(0, 3) })) }),
    );
    await expect(generateQuiz(input, { apiKey: 'k', fetch: threeOptions.f })).rejects.toMatchObject({
      kind: 'format',
    });
  });

  it('exports Markdown, Kahoot/Forms CSV and a printable page', () => {
    const md = quizToMarkdown(QUIZ, 'Free fall');
    expect(md).toMatch(/^# Free fall\n\n## Summary/);
    expect(md).toContain('1. Q1');
    expect(md).toContain('**Answer:** C.');
    const csv = quizToCsv(QUIZ).split('\r\n');
    expect(csv[0]).toBe('Question,Answer 1,Answer 2,Answer 3,Answer 4,Time limit (sec),Correct answer(s)');
    expect(csv[1]).toBe(
      '"Q1: Which lands first, ""heavy"" or light?",1 kg,10 kg,Same time,"It depends, on air",30,3',
    );
    expect(csv).toHaveLength(7); // header + 5 + trailing empty
    const html = quizToHtml({ ...QUIZ, summary: '<b>x</b>' }, 'Free <fall>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('<title>Free &lt;fall&gt; · quiz</title>');
    expect(html).toContain('class="answers"');
  });
});
