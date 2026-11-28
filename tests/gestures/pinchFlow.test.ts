import { describe, it, expect } from 'vitest';
import { GestureRecognizer } from '../../src/input/gestureRecognizer';
import type { GestureEvent, HandFrame } from '../../src/input/types';
import { matchKey } from '../../src/input/sources/KeyboardSource';

const mouse = (x: number, y: number, down: boolean, secondary = false): HandFrame => ({
  id: 'mouse',
  source: 'mouse',
  cursor: { x, y },
  pinchRatio: down ? 0 : 1,
  confidence: 1,
  secondary: down && secondary,
});
const cam = (x: number, y: number, ratio: number): HandFrame => ({
  id: 'cam0',
  source: 'camera',
  cursor: { x, y },
  pinchRatio: ratio,
  confidence: 1,
});

/** Run frames at 60 fps; returns all events with timestamps. */
function run(r: GestureRecognizer, frames: (HandFrame | null)[], t0 = 0) {
  const out: (GestureEvent & { t: number })[] = [];
  frames.forEach((f, i) => {
    const t = t0 + i * (1000 / 60);
    for (const e of r.update(f ? [f] : [], t)) out.push({ ...e, t });
  });
  return out;
}
const kinds = (ev: { kind: string }[]) => ev.filter((e) => e.kind !== 'move').map((e) => e.kind);

describe('pinch flow', () => {
  it('quick click → press, release, tap', () => {
    const r = new GestureRecognizer();
    const ev = run(r, [
      mouse(100, 100, false),
      mouse(100, 100, true),
      mouse(101, 100, true),
      mouse(101, 100, false),
    ]);
    expect(kinds(ev)).toEqual(['press', 'release', 'tap']);
  });

  it('long still press on empty space → hold after 550 ms, no tap', () => {
    const r = new GestureRecognizer();
    const frames = [
      mouse(100, 100, false),
      ...Array.from({ length: 40 }, () => mouse(102, 101, true)),
      mouse(102, 101, false),
    ];
    const ev = run(r, frames);
    expect(kinds(ev)).toEqual(['press', 'hold', 'release']);
    const press = ev.find((e) => e.kind === 'press')!;
    const hold = ev.find((e) => e.kind === 'hold')!;
    expect(hold.t - press.t).toBeGreaterThanOrEqual(550);
    expect(hold.t - press.t).toBeLessThan(600);
  });

  it('consumed press (grab) never holds', () => {
    const r = new GestureRecognizer();
    const out: string[] = [];
    for (let i = 0; i < 50; i++) {
      const evs = r.update([mouse(100, 100, i > 0 && i < 49)], i * 16.7);
      for (const e of evs) {
        out.push(e.kind);
        if (e.kind === 'press') r.consume('mouse');
      }
    }
    expect(out).not.toContain('hold');
  });

  it('drag → press, moves, release; no tap or hold', () => {
    const r = new GestureRecognizer();
    const frames = [
      mouse(100, 100, false),
      ...Array.from({ length: 50 }, (_, i) => mouse(100 + i * 10, 100, true)),
      mouse(600, 100, false),
    ];
    const ev = run(r, frames);
    expect(kinds(ev)).toEqual(['press', 'release']);
    expect(ev.filter((e) => e.kind === 'move').length).toBeGreaterThan(40);
  });

  it('right click → immediate hold', () => {
    const r = new GestureRecognizer();
    const ev = run(r, [mouse(5, 5, false), mouse(5, 5, true, true), mouse(5, 5, false)]);
    expect(kinds(ev)).toEqual(['press', 'hold', 'release']);
  });

  it('camera pinch uses hysteresis (on 0.28, off 0.42)', () => {
    const r = new GestureRecognizer();
    const ratios = [0.6, 0.3, 0.25, 0.35, 0.4, 0.3, 0.45, 0.6];
    const ev = run(
      r,
      ratios.map((x) => cam(10, 10, x)),
    );
    expect(kinds(ev)).toEqual(['press', 'release', 'tap']);
  });

  it('camera hand lost mid-pinch releases after the 250 ms grace', () => {
    const r = new GestureRecognizer();
    const frames: (HandFrame | null)[] = [
      cam(10, 10, 0.1),
      cam(10, 10, 0.1),
      ...Array.from({ length: 20 }, () => null),
    ];
    const ev = run(r, frames);
    const rel = ev.find((e) => e.kind === 'release')!;
    expect(rel).toBeTruthy();
    expect((rel as { lost?: boolean }).lost).toBe(true);
    expect(rel.t - 1000 / 60).toBeGreaterThanOrEqual(249.9);
    expect(kinds(ev)).toContain('lost');
  });

  it('mouse leaving releases immediately', () => {
    const r = new GestureRecognizer();
    const ev = run(r, [mouse(1, 1, true), null]);
    expect(kinds(ev)).toEqual(['press', 'release', 'lost']);
  });

  it('hold progress grows', () => {
    const r = new GestureRecognizer();
    r.update([mouse(0, 0, true)], 0);
    r.update([mouse(0, 0, true)], 275);
    expect(r.holdProgress('mouse', 275)).toBeCloseTo(0.5, 1);
  });
});

describe('keymap', () => {
  const k = (key: string, o: Partial<KeyboardEvent> = {}) =>
    matchKey({ key, shiftKey: false, ctrlKey: false, metaKey: false, ...o })?.command;
  it('maps keys to commands', () => {
    expect(k(' ')).toBe('release');
    expect(k('p')).toBe('pause');
    expect(k('P', { shiftKey: true })).toBe('pause');
    expect(k('z')).toBe('undo');
    expect(k('Z', { shiftKey: true })).toBe('redo');
    expect(k('z', { ctrlKey: true })).toBe('undo');
    expect(k('r', { ctrlKey: true })).toBe('record');
    expect(k('r')).toBe('reset');
    expect(k('PageDown')).toBe('next');
    expect(k('Escape')).toBe('escape');
    expect(k('F9')).toBe('record');
    expect(k('j')).toBeUndefined();
  });
});
