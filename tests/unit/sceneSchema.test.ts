import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { allDefs } from '../../src/equipment/registry';
import { Lab } from '../../src/sim/lab';
import { EventBus } from '../../src/core/events';
import { parseScene, parseLesson, safeParseScene } from '../../src/lessons/schema';

describe('serializer round-trip (spec 05 §1)', () => {
  for (const def of allDefs()) {
    it(`${def.type}: create → serialize → deserialize → serialize is identical`, () => {
      const lab = new Lab({ bus: new EventBus() });
      lab.add(def.type, { x: 700, y: 400 });
      // Whole lab: some items bring company (a standalone rope's bob).
      const s1 = JSON.parse(JSON.stringify(lab.serializeThings()));
      const lab2 = new Lab({ bus: new EventBus() });
      lab2.loadThings(s1);
      expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(s1);
    });
  }
});

describe('scene schema', () => {
  it('fills defaults for a minimal scene', () => {
    const s = parseScene({ id: 's1' });
    expect(s.version).toBe(1);
    expect(s.world).toEqual({ g: 9.81, gName: 'Earth', air: false, timeScale: 1 });
    expect(s.layout).toBe('full');
    expect(s.things).toEqual([]);
    expect(s.tools.graphs).toEqual([]);
  });
  it('rejects NaN positions and bad layouts with a readable error', () => {
    const bad = safeParseScene({
      id: 's',
      things: [{ id: 'a', type: 'ball', name: 'B', x: NaN, y: 0, data: {} }],
    });
    expect(bad.ok).toBe(false);
    expect(safeParseScene({ id: 's', layout: 'sideways' }).ok).toBe(false);
  });
  it('validates steps and cards', () => {
    const s = parseScene({
      id: 's',
      steps: [
        {
          id: 'st1',
          actions: [
            { kind: 'show', ids: ['a'] },
            { kind: 'wait', ms: 500 },
          ],
        },
      ],
      cards: [{ id: 'c1', question: 'Which lands first?', options: ['1 kg', '10 kg', 'Same'], answer: 2 }],
    });
    expect(s.steps[0].actions.length).toBe(2);
    expect(s.cards[0].autoPause).toBe(true);
    expect(() =>
      parseScene({ id: 's', cards: [{ id: 'c', question: 'q', options: ['only one'] }] }),
    ).toThrow();
  });
  it('lessons need at least one scene', () => {
    expect(() => parseLesson({ id: 'l', scenes: [] })).toThrow();
    expect(parseLesson({ id: 'l', scenes: [{ id: 's' }] }).subject).toBe('physics');
  });
});
