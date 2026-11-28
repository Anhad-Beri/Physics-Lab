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
