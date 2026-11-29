import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupCards, cardView, sceneCards } from '../../src/app/cardSetup';
import { cardFromAsk } from '../../src/teaching/predictCard';
import { serializeScene, loadScene } from '../../src/lessons/sceneIO';

function setup() {
  sceneCards.value = [];
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  const ctl = setupCards(app);
  return { app, ctl };
}

describe('predict-then-reveal cards (spec 04 §8)', () => {
  it('cardFromAsk: 2–4 options, first marked answer, think time clamped', () => {
    expect(cardFromAsk('c', 'Q?', ['a'])).toBeNull();
    expect(cardFromAsk('c', ' ', ['a', 'b'])).toBeNull();
    const c = cardFromAsk('c', 'Which?', ['1 kg', '10 kg', 'Same', 'x', 'y'], [2], 2)!;
    expect(c.options).toHaveLength(4);
    expect(c.answer).toBe(2);
    expect(c.thinkSeconds).toBe(5);
  });

  it('ask pauses; Space reveals and resumes; a second reveal shows the answer; Esc hides', () => {
    const { app } = setup();
    expect(app.clock.paused).toBe(false);
    app.runText('ask Which lands first? | 1 kg | 10 kg | *Same time');
    expect(cardView.value.phase).toBe('asking');
    expect(cardView.value.card!.answer).toBe(2);
    expect(app.clock.paused).toBe(true);
    app.commands.run('release'); // Space
    expect(cardView.value.phase).toBe('revealed');
    expect(app.clock.paused).toBe(false);
    app.commands.run('release');
    expect(cardView.value.phase).toBe('answered');
    // With the card answered, Space is Release again (nothing frozen: no change).
    app.commands.run('release');
    expect(cardView.value.phase).toBe('answered');
    expect(app.escapeHandlers.some((h) => h())).toBe(true);
    expect(cardView.value.phase).toBe('hidden');
  });

  it('pausing after the reveal ends the experiment (answer shown); Release reveals', () => {
    const { app } = setup();
    app.commands.run('ask', { question: 'Q?', options: ['A', 'B'], correct: [0] });
    app.commands.run('release'); // what thumbs-up runs (poseActions)
    expect(cardView.value.phase).toBe('revealed');
    app.pause();
    expect(cardView.value.phase).toBe('answered');
  });

  it('a card asked while already paused stays paused after the reveal; votes; saved with the scene', () => {
    const { app } = setup();
    app.pause();
    app.commands.run('ask', { question: 'Q?', options: ['A', 'B', 'C'] });
    app.commands.run('cardVotes', { counts: [3, 1, 0] });
    expect(cardView.value.votes).toEqual([3, 1, 0]);
    app.commands.run('cardReveal');
    expect(app.clock.paused).toBe(true);
    const s = serializeScene(app);
    expect(s.cards).toHaveLength(1);
    sceneCards.value = [];
    loadScene(app, s);
    expect(sceneCards.value.map((c) => c.question)).toEqual(['Q?']);
    expect(cardView.value.phase).toBe('hidden');
    app.commands.run('cardShow', { id: s.cards[0].id });
    expect(cardView.value.phase).toBe('asking');
  });
});
