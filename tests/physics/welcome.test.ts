import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { GROUND_Y } from '../../src/core/units';
import { welcomeLesson } from '../../src/lessons/templates/welcome';

/** T137: the first-run welcome tour loads, runs, and its prediction card's answer is physically right. */
describe('welcome lesson', () => {
  const lesson = welcomeLesson();

  it('has the four tour scenes with notes and a valid card', () => {
    expect(lesson.title).toBe('👋 Welcome to LiveLab');
    expect(lesson.scenes.map((s) => s.title)).toEqual([
      'Grab and throw',
      'Draw with chalk',
      'Graphs and replay',
      'Ask the class',
    ]);
    for (const s of lesson.scenes) expect(s.notes.length).toBeGreaterThan(100);
    const card = lesson.scenes[3].cards[0];
    expect(card.options[card.answer ?? -1]).toBe('They land together');
  });

  it.each(lesson.scenes.map((s) => [s.title, s] as const))('%s: loads and runs 3 s with no NaN', (_t, s) => {
    const lab = new Lab();
    lab.world.air = s.world.air;
    lab.loadThings(JSON.parse(JSON.stringify(s.things)));
    lab.release();
    for (let i = 0; i < 180; i++) lab.step();
    for (const t of lab.things)
      for (const b of t.bodies)
        expect([b.position.x, b.position.y].every(Number.isFinite), t.name).toBe(true);
  });

  it('predict scene: in a vacuum the feather and the bowling ball land within one frame of each other', () => {
    const s = lesson.scenes[3];
    const lab = new Lab();
    lab.world.air = false;
    lab.loadThings(JSON.parse(JSON.stringify(s.things)));
    lab.release();
    const landed: Record<string, number> = {};
    for (let i = 1; i <= 240; i++) {
      lab.step();
      for (const t of lab.things) {
        const b = t.bodies[0];
        if (landed[t.name] === undefined && b.bounds.max.y >= GROUND_Y - 1) landed[t.name] = i;
      }
    }
    expect(Object.keys(landed).sort()).toEqual(['Bowling ball', 'Feather']);
    // Same acceleration: equal drops at every moment, so they land on the same frame (±1 for contact).
    expect(Math.abs(landed['Feather'] - landed['Bowling ball'])).toBeLessThanOrEqual(1);
  });
});
