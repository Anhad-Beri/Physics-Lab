import { describe, it, expect } from 'vitest';
import { ChalkStore, FADE_MS, chalkColour } from '../../src/drawing/chalk';
import { THEMES } from '../../src/render/themes';

const pts = (y: number) => [
  { x: 100, y },
  { x: 300, y },
];

describe('ChalkStore (spec 03 §3)', () => {
  it('adds, serializes and loads strokes', () => {
    const c = new ChalkStore();
    c.add({ points: pts(100), color: '#ffd166', width: 6, kind: 'chalk', persist: true }, 0);
    const json = c.serialize();
    expect(json).toHaveLength(1);
    expect(json[0]).not.toHaveProperty('bornAt');
    const d = new ChalkStore();
    d.load(json, 500);
    expect(d.strokes[0].points).toEqual(pts(100));
    expect(d.strokes[0].bornAt).toBe(500);
  });

  it('fade-mode strokes fade over 8 s and are removed', () => {
    const c = new ChalkStore();
    const keep = c.add({ points: pts(100), color: '#fff', width: 6, kind: 'chalk', persist: true }, 0);
    const fade = c.add({ points: pts(200), color: '#fff', width: 6, kind: 'chalk', persist: false }, 0);
    expect(c.alpha(fade, FADE_MS / 2)).toBeCloseTo(0.5);
    expect(c.alpha(keep, 1e9)).toBe(1);
    expect(c.expire(FADE_MS - 1)).toBe(false);
    expect(c.expire(FADE_MS + 1)).toBe(true);
    expect(c.strokes.map((s) => s.id)).toEqual([keep.id]);
  });

  it('eraser finds strokes near its path; clear empties', () => {
    const c = new ChalkStore();
    const a = c.add({ points: pts(100), color: '#fff', width: 6, kind: 'chalk', persist: true }, 0);
    c.add({ points: pts(400), color: '#fff', width: 6, kind: 'chalk', persist: true }, 0);
    expect(c.near([{ x: 200, y: 110 }], 14)).toEqual([a.id]);
    expect(c.near([{ x: 200, y: 250 }], 14)).toEqual([]);
    expect(c.remove([a.id])).toBe(1);
    c.clear();
    expect(c.strokes).toHaveLength(0);
  });

  it('white chalk turns dark on the whiteboard theme', () => {
    expect(chalkColour('#ffffff', THEMES.whiteboard)).toBe(THEMES.whiteboard.text);
    expect(chalkColour('#ffffff', THEMES.chalkboard)).toBe('#ffffff');
    expect(chalkColour('#ff5d6c', THEMES.whiteboard)).toBe('#ff5d6c');
  });
});
