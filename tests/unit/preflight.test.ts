import { describe, it, expect } from 'vitest';
import {
  framingCheck,
  handCheck,
  lightCheck,
  meanLuma,
  micCheck,
  minutesThatFit,
  storageCheck,
} from '../../src/recording/preflightChecks';

const GB = 1024 ** 3;
const MB = 1024 ** 2;

describe('preflight checks (spec 09 §3)', () => {
  it('mean luma (Rec.601) of RGBA pixels', () => {
    expect(meanLuma([255, 255, 255, 255, 0, 0, 0, 255])).toBeCloseTo(127.5, 1);
    expect(meanLuma([0, 255, 0, 255])).toBeCloseTo(149.7, 1);
    expect(meanLuma([])).toBe(0);
  });

  it('light: ≥ 70 green, 50–70 yellow with boost, < 50 red', () => {
    expect(lightCheck(120).level).toBe('ok');
    expect(lightCheck(70).level).toBe('ok');
    expect(lightCheck(60)).toMatchObject({ level: 'warn', action: 'boost' });
    expect(lightCheck(30)).toMatchObject({ level: 'bad', action: 'boost' });
    expect(lightCheck(30).text).toMatch(/light|window/);
    expect(lightCheck(null).level).toBe('pending');
  });

  it('framing: centred face ok; off-centre, too close/far, none', () => {
    expect(framingCheck({ x: 0.42, y: 0.2, w: 0.16, h: 0.25 }, 'ready').level).toBe('ok');
    expect(framingCheck({ x: 0.05, y: 0.2, w: 0.16, h: 0.25 }, 'ready').text).toMatch(/centre/);
    expect(framingCheck({ x: 0.2, y: 0.1, w: 0.6, h: 0.7 }, 'ready').text).toMatch(/close/);
    expect(framingCheck({ x: 0.48, y: 0.3, w: 0.05, h: 0.07 }, 'ready').text).toMatch(/far/);
    expect(framingCheck(null, 'ready').level).toBe('bad');
    expect(framingCheck(null, 'unavailable').level).toBe('warn');
  });

  it('hand tracking: average score over the window', () => {
    expect(handCheck([0.9, 0.95], true).level).toBe('ok');
    expect(handCheck([0.6, 0.7], true).level).toBe('warn');
    expect(handCheck([0.3, 0.5], true).level).toBe('bad');
    expect(handCheck([], true).level).toBe('pending');
    expect(handCheck([], false).level).toBe('warn');
  });

  it('mic: red when silent for 3 s or blocked', () => {
    expect(micCheck({ available: true, level: 0.3, silentMs: 0 }).level).toBe('ok');
    expect(micCheck({ available: true, level: 0, silentMs: 2500 }).level).toBe('ok');
    expect(micCheck({ available: true, level: 0, silentMs: 3200 }).level).toBe('bad');
    expect(micCheck({ available: false, level: 0, silentMs: 0 }).level).toBe('bad');
  });

  it('storage: yellow < 2 GB, red < 500 MB', () => {
    expect(storageCheck({ quota: 10 * GB, usage: GB }).level).toBe('ok');
    expect(storageCheck({ quota: 1.5 * GB, usage: 0 }).level).toBe('warn');
    expect(storageCheck({ quota: 400 * MB, usage: 0 }).text).toMatch(/400 MB/);
    expect(storageCheck({ quota: 400 * MB, usage: 0 }).level).toBe('bad');
    expect(storageCheck(null).level).toBe('warn');
    expect(minutesThatFit(GB, 5e6)).toBe(28);
  });
});
