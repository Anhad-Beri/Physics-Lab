import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { suggest } from '../../src/ui/CommandBar';

describe('command bar suggestions', () => {
  it('shows recent commands when empty', () => {
    expect(suggest('', ['gravity moon', 'add ball'])).toEqual(['gravity moon', 'add ball']);
  });
  it('completes the last word from equipment phrases', () => {
    const s = suggest('add 3 bal', []);
    expect(s[0]).toBe('add 3 ball');
  });
  it('prefers recent matches and caps the list', () => {
    const s = suggest('a', ['add 2 boxes'], 4);
    expect(s[0]).toBe('add 2 boxes');
    expect(s.length).toBeLessThanOrEqual(4);
  });
});

describe('command phrases (T131)', () => {
  it('suggests commands as well as equipment, and every suggested command parses', async () => {
    const { commandPhrases, parse } = await import('../../src/commands/parser');
    expect(suggest('gra', [], 8)).toContain('graph velocity');
    expect(suggest('layout s', [], 8)).toContain('layout side');
    expect(suggest('theme', [], 8)).toContain('theme chalkboard');
    for (const c of commandPhrases()) {
      const cmds = parse(c);
      expect(cmds.length, c).toBeGreaterThan(0);
      expect(
        cmds.some((x) => x.kind === 'unknown' || x.kind === 'custom'),
        c,
      ).toBe(false);
    }
  });
});
