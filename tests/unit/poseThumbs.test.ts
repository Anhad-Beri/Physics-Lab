import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { holdPose, seq, gap } from '../fixtures/hands';
import { setupCards, cardView, sceneCards } from '../../src/app/cardSetup';
import { thumbsUpContext } from '../../src/app/poseActions';

const thumbs = () => seq(gap(100), holdPose('thumbsUp', { x: 800, y: 450 }, 600));

describe('thumbs-up hold → release / fire / reveal (T078)', () => {
  it('releases frozen things', () => {
    const { app, play, holds } = handRig();
    const ball = app.lab.add('ball', { x: 400, y: 300 }, {});
    ball.frozen = true;
    const released: string[][] = [];
    app.bus.on('release', (e) => released.push(e.ids));
    expect(thumbsUpContext(app)).toBe('release');
    play(thumbs());
    expect(holds()).toEqual(['thumbsUp']);
    expect(released).toEqual([[ball.id]]);
  });

  it('reveals the prediction card while one is asking (and does not release)', () => {
    sceneCards.value = [];
    const { app, play } = handRig((a) => setupCards(a));
    const ball = app.lab.add('ball', { x: 400, y: 300 }, {});
    ball.frozen = true;
    const released: string[][] = [];
    app.bus.on('release', (e) => released.push(e.ids));
    app.commands.run('ask', { question: 'Which?', options: ['A', 'B'] });
    expect(thumbsUpContext(app)).toBe('reveal');
    play(thumbs());
    expect(cardView.value.phase).toBe('revealed');
    expect(released).toEqual([]);
    expect(app.clock.paused).toBe(false);
  });

  it('fires a launcher when one is on stage and a fire command exists', () => {
    let fired = 0;
    const { app, play } = handRig((a) =>
      a.commands.register({ name: 'fire', label: 'Fire', run: () => fired++ }),
    );
    // A stand-in launcher thing (the real one arrives with its equipment).
    const t = app.lab.add('ball', { x: 300, y: 700 }, {});
    t.type = 'launcher';
    expect(thumbsUpContext(app)).toBe('fire');
    play(thumbs());
    expect(fired).toBe(1);
  });
});
