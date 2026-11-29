import { describe, it, expect } from 'vitest';
import {
  migrate,
  parseScene,
  parseLesson,
  safeParseScene,
  NewerVersionError,
  SCENE_VERSION,
  type Migration,
} from '../../src/lessons/schema';

describe('scene schema versioning and migrations (spec 05 §1)', () => {
  it('current-version scenes pass through unchanged', () => {
    const s = { version: SCENE_VERSION, id: 's1', things: [] };
    expect(migrate(s)).toEqual(s);
    expect(parseScene(s).version).toBe(SCENE_VERSION);
  });

  it('a prototype-era scene (v0: no version, "objects") upgrades', () => {
    const s = parseScene({ id: 'old', objects: [{ id: 'a', type: 'ball', x: 1, y: 2, angle: 0, data: {} }] });
    expect(s.version).toBe(SCENE_VERSION);
    expect(s.things.map((t) => t.type)).toEqual(['ball']);
  });

  it('migrations chain step by step to the target and never mutate the input', () => {
    const chain: Record<number, Migration> = {
      1: (s) => ({ ...s, a: 1 }),
      2: (s) => ({ ...s, b: (s.a as number) + 1 }),
    };
    const input = { version: 1, id: 'x' };
    expect(migrate(input, chain, 3)).toEqual({ version: 3, id: 'x', a: 1, b: 2 });
    expect(input).toEqual({ version: 1, id: 'x' });
    expect(() => migrate({ version: 1 }, {}, 2)).toThrow(/No migration/);
  });

  it('files from a newer LiveLab are refused with a clear message', () => {
    expect(() => parseScene({ version: SCENE_VERSION + 1, id: 'n' })).toThrow(NewerVersionError);
    const r = safeParseScene({ version: SCENE_VERSION + 5, id: 'n' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/newer LiveLab/);
  });

  it('lessons migrate their scenes too', () => {
    const l = parseLesson({ id: 'L', scenes: [{ id: 's', objects: [] }] });
    expect(l.scenes[0].things).toEqual([]);
  });
});
