import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { store } from '../core/store';
import { AiQuizError, generateQuiz, type Quiz, type QuizInput } from '../integrations/aiQuiz';
import { takeCaptions } from './captionsSetup';
import { lesson } from './lessonSetup';
import type { App } from './App';

export interface AiQuizUi {
  open: boolean;
  status: 'idle' | 'working' | 'done' | 'error';
  quiz: Quiz | null;
  error: string;
}
export const aiQuizUi = signal<AiQuizUi>({ open: false, status: 'idle', quiz: null, error: '' });
const patch = (p: Partial<AiQuizUi>) => (aiQuizUi.value = { ...aiQuizUi.value, ...p });

/** What would be sent: the take's transcript text and the scene titles (nothing else). */
export function quizInput(app: App): QuizInput {
  const l = lesson.value;
  return {
    title: l?.title || store.lessonTitle.value || app.scene?.title || 'Lesson',
    transcript: (takeCaptions.value ?? [])
      .map((c) => c.text.trim())
      .filter(Boolean)
      .join(' '),
    sceneTitles: l?.scenes.map((s) => s.title) ?? (app.scene ? [app.scene.title] : []),
  };
}

/** AI summary + quiz (spec 08 §5): opt-in, the teacher's own key, from the review dialog. */
export function setupAiQuiz(app: App): void {
  let ctl: AbortController | null = null;
  app.bus.on('record:state', ({ state, prev }) => {
    if (state === 'recording' && prev !== 'paused') patch({ status: 'idle', quiz: null, error: '' });
    if (state !== 'review') close();
  });
  const close = () => {
    ctl?.abort();
    ctl = null;
    if (aiQuizUi.value.status === 'working') patch({ status: 'idle' });
    patch({ open: false });
  };
  app.commands.register({
    name: 'aiQuiz',
    label: '✨ AI summary and quiz',
    run: () => patch({ open: true }),
  });
  app.commands.register({ name: 'aiQuizClose', label: 'Close the AI quiz', run: close });
  app.commands.register({
    name: 'aiQuizGenerate',
    label: 'Make the AI summary and quiz',
    run: () => {
      ctl?.abort();
      ctl = new AbortController();
      const signal = ctl.signal;
      patch({ status: 'working', error: '' });
      const { anthropicKey, model } = settings.value.integrations;
      generateQuiz(quizInput(app), { apiKey: anthropicKey, model, signal })
        .then((quiz) => !signal.aborted && patch({ status: 'done', quiz }))
        .catch((e: unknown) => {
          if (signal.aborted) return;
          patch({
            status: 'error',
            error: e instanceof AiQuizError ? e.message : 'Something went wrong: try again',
          });
        });
    },
  });
  app.escapeHandlers.unshift(() => {
    if (!aiQuizUi.value.open) return false;
    close();
    return true;
  });
}
