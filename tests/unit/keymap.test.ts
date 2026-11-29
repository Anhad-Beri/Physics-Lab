import { describe, it, expect } from 'vitest';
import { KEYMAP, matchKey } from '../../src/input/sources/KeyboardSource';
import { keyRows } from '../../src/ui/HelpDialog';

const ev = (b: (typeof KEYMAP)[number]) => ({
  key: b.key.length === 1 && b.shift ? b.key.toUpperCase() : b.key,
  shiftKey: !!b.shift || b.key === '?' || b.key === '+',
  ctrlKey: !!b.ctrl,
  metaKey: false,
});

/** Commands whose features arrive in later tasks (the e2e table skips them until registered). */
export const LATER: Record<string, string> = {
  record: 'T04x recording',
  next: 'steps/scenes',
  prev: 'steps/scenes',
  replay: 'replay buffer',
  graph: 'graphs',
  fbd: 'free-body diagrams',
  trails: 'trails',
  stopwatch: 'stopwatch',
  drawCycle: 'drawing',
};

describe('keyboard map (spec 02 §6)', () => {
  it.each(KEYMAP.map((b) => [b.label ?? b.key, b] as const))('%s resolves to its own binding', (_l, b) => {
    const m = matchKey(ev(b));
    expect(m?.command).toBe(b.command);
    expect(m?.args).toEqual(b.args);
  });

  it('covers every key in the spec table', () => {
    const need = [
      'Space',
      'P',
      'S',
      '.',
      'Z',
      'Shift+Z',
      'R',
      '→',
      '←',
      'PageDown',
      'PageUp',
      'E',
      'D',
      'C',
      'X',
      'M',
      'L',
      'Q',
      'G',
      'F',
      'T',
      'Del',
      'Backspace',
      '/',
      'F9',
      'Ctrl+R',
      'B',
      'Esc',
      '?',
      'H',
    ];
    const labels = KEYMAP.map((b) => b.label);
    for (const k of need) expect(labels, k).toContain(k);
  });

  it('clicker keys map to next / prev / blank / escape', () => {
    const cl = KEYMAP.filter((b) => b.clicker).map((b) => `${b.key}:${b.command}`);
    expect(cl).toEqual(
      expect.arrayContaining([
        'PageDown:next',
        'PageUp:prev',
        'ArrowRight:next',
        'ArrowLeft:prev',
        'b:blank',
        'Escape:escape',
      ]),
    );
  });

  it('Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y and Cmd variants', () => {
    expect(matchKey({ key: 'z', shiftKey: false, ctrlKey: true, metaKey: false })?.command).toBe('undo');
    expect(matchKey({ key: 'Z', shiftKey: true, ctrlKey: true, metaKey: false })?.command).toBe('redo');
    expect(matchKey({ key: 'z', shiftKey: false, ctrlKey: false, metaKey: true })?.command).toBe('undo');
    expect(matchKey({ key: 'y', shiftKey: false, ctrlKey: true, metaKey: false })?.command).toBe('redo');
    expect(matchKey({ key: 'q', shiftKey: false, ctrlKey: true, metaKey: false })).toBeNull();
  });

  it('cheat-sheet rows: every visible binding listed once, duplicates merged', () => {
    const rows = keyRows();
    const rec = rows.find((r) => r.command === 'record')!;
    expect(rec.keys).toEqual(['Ctrl+R', 'F9']);
    expect(rows.some((r) => r.keys.includes('Ctrl+Y'))).toBe(false);
    for (const b of KEYMAP.filter((x) => !x.hidden)) expect(b.desc, b.label).toBeTruthy();
  });
});
