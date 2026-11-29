import { describe, it, expect } from 'vitest';
import { VoteBox } from '../../src/live/votes';

describe('live votes (spec 08 §4)', () => {
  const open = { card: 'c1', options: 3 };
  it('one vote per student, changeable; tallies per option', () => {
    const b = new VoteBox();
    expect(b.vote('s1', 'c1', 0, open)).toBe(true);
    expect(b.vote('s2', 'c1', 2, open)).toBe(true);
    expect(b.vote('s3', 'c1', 2, open)).toBe(true);
    expect(b.tally('c1', 3)).toEqual([1, 0, 2]);
    b.vote('s3', 'c1', 1, open); // changed their mind
    expect(b.tally('c1', 3)).toEqual([1, 1, 1]);
    expect(b.size).toBe(3);
  });
  it('closed voting, other cards and bad options do not count; leaving removes the vote', () => {
    const b = new VoteBox();
    expect(b.vote('s1', 'c1', 0, null)).toBe(false);
    expect(b.vote('s1', 'old', 0, open)).toBe(false);
    expect(b.vote('s1', 'c1', 3, open)).toBe(false);
    expect(b.vote('s1', 'c1', -1, open)).toBe(false);
    b.vote('s1', 'c1', 1, open);
    expect(b.remove('s1')).toBe(true);
    expect(b.tally('c1', 3)).toEqual([0, 0, 0]);
    b.vote('s2', 'c1', 1, open);
    b.clear();
    expect(b.size).toBe(0);
  });
});
