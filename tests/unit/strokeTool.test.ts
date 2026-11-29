import { describe, it, expect } from 'vitest';
import { StrokeTool } from '../../src/input/tools/StrokeTool';
import type { FinishedStroke } from '../../src/drawing/strokes';

describe('StrokeTool', () => {
  it('press/move/release produce a processed stroke; short ones are taps', () => {
    const strokes: FinishedStroke[] = [];
    const taps: unknown[] = [];
    const t = new StrokeTool({
      name: 'draw',
      kind: 'physical',
      colour: () => '#fff',
      dashed: true,
      now: () => 0,
      onStroke: (s) => strokes.push(s),
      onTap: (at) => taps.push(at),
    });
    expect(t.press({ kind: 'press', hand: 'm', at: { x: 0, y: 0 }, source: 'mouse' })).toBe(true);
    for (let i = 1; i <= 20; i++)
      t.move({ kind: 'move', hand: 'm', at: { x: i * 10, y: 0 }, source: 'mouse' });
    t.release({ kind: 'release', hand: 'm', at: { x: 200, y: 0 }, source: 'mouse' });
    expect(strokes).toHaveLength(1);
    expect(strokes[0].points).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ]);
    t.press({ kind: 'press', hand: 'm', at: { x: 5, y: 5 }, source: 'mouse' });
    t.release({ kind: 'release', hand: 'm', at: { x: 7, y: 5 }, source: 'mouse' });
    expect(taps).toEqual([{ x: 5, y: 5 }]);
  });
});
