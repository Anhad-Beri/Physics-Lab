import { describe, it, expect } from 'vitest';
import { fmtBytes, takeFileName } from '../../src/ui/ReviewDialog';
import { fmtElapsed } from '../../src/ui/RecordingChrome';

describe('review helpers', () => {
  it('file names are safe and dated', () => {
    const d = new Date(2026, 10, 28, 14, 5);
    expect(takeFileName('Projectile motion', 'video/mp4', d)).toBe(
      'LiveLab - Projectile motion - 2026-11-28 14-05.mp4',
    );
    expect(takeFileName('a/b:c*?', 'video/webm', d)).toBe('LiveLab - a b c - 2026-11-28 14-05.webm');
    expect(takeFileName('  ', 'video/mp4', d)).toMatch(/^LiveLab - Lesson - /);
  });
  it('sizes and durations', () => {
    expect(fmtBytes(500)).toBe('1 KB');
    expect(fmtBytes(2.5 * 1024 ** 2)).toBe('2.5 MB');
    expect(fmtBytes(3 * 1024 ** 3)).toBe('3.00 GB');
    expect(fmtElapsed(65_400)).toBe('1:05');
    expect(fmtElapsed(3_725_000)).toBe('1:02:05');
  });
});
