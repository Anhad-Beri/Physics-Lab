import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, watchErrors } from './helpers';

test.describe.configure({ mode: 'serial' });

const QUIZ = {
  summary: 'Two balls of different mass fall together: g does not depend on mass.',
  keyTerms: ['free fall', 'g'],
  quiz: Array.from({ length: 5 }, (_, i) => ({
    question: `Question ${i + 1}?`,
    options: ['1 kg', '10 kg', 'Same time', 'Never'],
    answerIndex: 2,
    explanation: 'All masses fall at g without air.',
  })),
};

test('S08 §5 AI summary + quiz (mocked API): opt-in notice, request content, result, CSV export', async ({
  page,
}) => {
  test.setTimeout(90000);
  const noErrors = watchErrors(page);
  await page.addInitScript(() => {
    class FakeRec {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      start() {
        setTimeout(() => {
          const r = Object.assign([{ transcript: 'watch the two balls land together', confidence: 0.9 }], {
            isFinal: true,
          });
          this.onresult?.({ resultIndex: 0, results: [r] });
        }, 1000);
      }
      stop() {
        setTimeout(() => this.onend?.(), 0);
      }
      abort() {
        this.stop();
      }
    }
    Object.assign(window, { SpeechRecognition: FakeRec, webkitSpeechRecognition: FakeRec });
  });
  const sent: { headers: Record<string, string>; body: string }[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    sent.push({ headers: req.headers(), body: req.postData() ?? '' });
    if (req.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      });
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        id: 'msg_e2e',
        type: 'message',
        role: 'assistant',
        model: 'claude-sonnet-5-5',
        content: [{ type: 'text', text: JSON.stringify(QUIZ) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 50, output_tokens: 300 },
      }),
    });
  });
  await openApp(page);
  await page.evaluate(() => {
    window.__livelab.app.commands.run('recordStart', {
      preset: '480p',
      countdown: 0,
      layout: 'full',
      captions: true,
    });
  });
  await expect.poll(() => page.evaluate(() => window.__livelab.recorderState())).toBe('recording');
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__livelab.app.commands.run('stop'));
  const review = page.getByRole('dialog', { name: 'Review recording' });
  await expect(review).toBeVisible({ timeout: 30000 });

  await review.getByRole('button', { name: /AI quiz/ }).click();
  const dlg = page.getByRole('dialog', { name: 'AI summary and quiz' });
  await expect(dlg.getByTestId('ai-privacy')).toContainText(
    'sends the transcript text (6 words) and scene titles',
  );
  // No key yet: the button stays off and nothing is sent.
  await expect(dlg.getByRole('button', { name: 'Make summary & quiz' })).toBeDisabled();
  expect(sent).toHaveLength(0);
  await page.evaluate(() => window.__livelab.updateSettings('integrations', { anthropicKey: 'sk-ant-e2e' }));
  await dlg.getByRole('button', { name: 'Make summary & quiz' }).click();
  await expect(dlg.getByTestId('ai-result')).toContainText('g does not depend on mass');
  await expect(dlg.getByTestId('ai-result').locator('li.correct')).toHaveCount(5);

  const post = sent.find((r) => r.body);
  expect(post).toBeTruthy();
  expect(post!.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
  const body = JSON.parse(post!.body);
  expect(body.model).toBe('claude-sonnet-5-5');
  expect(JSON.stringify(body.messages)).toContain('watch the two balls land together');
  expect(post!.body).not.toContain('sk-ant-e2e');

  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    dlg.getByRole('button', { name: /CSV/ }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/-quiz\.csv$/);
  const csv = readFileSync((await dl.path())!, 'utf8').split('\r\n');
  expect(csv[0]).toMatch(/^Question,Answer 1/);
  expect(csv[1]).toBe('Question 1?,1 kg,10 kg,Same time,Never,30,3');
  await page.evaluate(() => window.__livelab.updateSettings('integrations', { anthropicKey: '' }));
  noErrors();
});
