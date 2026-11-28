import type { Commands } from '../../app/commands';

export interface KeyBinding {
  /** KeyboardEvent.key (case-insensitive for letters). */
  key: string;
  shift?: boolean;
  ctrl?: boolean;
  command: string;
  args?: Record<string, unknown>;
  /** Shown in the cheat sheet. */
  label?: string;
}

/** Keyboard map (spec 02 §6) + presentation clicker keys (PageDown/PageUp/arrows/B). */
export const KEYMAP: KeyBinding[] = [
  { key: ' ', command: 'release', label: 'Space' },
  { key: 'p', command: 'pause', label: 'P' },
  { key: 's', command: 'slowmo', label: 'S' },
  { key: '.', command: 'frameStep', label: '.' },
  { key: 'z', shift: true, command: 'redo', label: 'Shift+Z' },
  { key: 'z', command: 'undo', label: 'Z' },
  { key: 'y', ctrl: true, command: 'redo', label: 'Ctrl+Y' },
  { key: 'z', ctrl: true, shift: true, command: 'redo', label: 'Ctrl+Shift+Z' },
  { key: 'z', ctrl: true, command: 'undo', label: 'Ctrl+Z' },
  { key: 'r', ctrl: true, command: 'record', label: 'Ctrl+R' },
  { key: 'r', command: 'reset', label: 'R' },
  { key: 'ArrowRight', command: 'next', label: '→' },
  { key: 'PageDown', command: 'next', label: 'PageDown' },
  { key: 'ArrowLeft', command: 'prev', label: '←' },
  { key: 'PageUp', command: 'prev', label: 'PageUp' },
  { key: 'e', command: 'menu', label: 'E' },
  { key: 'd', command: 'drawCycle', label: 'D' },
  { key: 'c', command: 'tool', args: { tool: 'chalk' }, label: 'C' },
  { key: 'x', command: 'tool', args: { tool: 'eraser' }, label: 'X' },
  { key: 'm', command: 'tool', args: { tool: 'measure' }, label: 'M' },
  { key: 'l', command: 'lock', label: 'L' },
  { key: 'q', command: 'replay', label: 'Q' },
  { key: 'g', command: 'graph', label: 'G' },
  { key: 'f', command: 'fbd', label: 'F' },
  { key: 't', command: 'trails', label: 'T' },
  { key: 'w', command: 'stopwatch', label: 'W' },
  { key: 'Delete', command: 'delete', label: 'Del' },
  { key: 'Backspace', command: 'delete', label: 'Backspace' },
  { key: '/', command: 'focusCommand', label: '/' },
  { key: 'F9', command: 'record', label: 'F9' },
  { key: 'b', command: 'blank', label: 'B' },
  { key: 'Escape', command: 'escape', label: 'Esc' },
  { key: '?', command: 'help', label: '?' },
  { key: 'h', command: 'help', label: 'H' },
  { key: '+', command: 'zoomIn', label: '+' },
  { key: '=', command: 'zoomIn', label: '=' },
  { key: '-', command: 'zoomOut', label: '-' },
  { key: '0', command: 'zoomReset', label: '0' },
  { key: '[', command: 'toggleSidebar', label: '[' },
];

const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
};

export function matchKey(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey'>,
  map = KEYMAP,
): KeyBinding | null {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  for (const b of map) {
    const bk = b.key.length === 1 ? b.key.toLowerCase() : b.key;
    if (bk !== key) continue;
    if (!!b.ctrl !== ctrl) continue;
    // Shift only matters for letters with an explicit shift binding.
    if (b.shift !== undefined && !!b.shift !== e.shiftKey) continue;
    return b;
  }
  return null;
}

/** Turns key presses into commands. Ignored while typing in inputs (except Escape). */
export class KeyboardSource {
  enabled = true;
  private off: () => void;

  constructor(
    private commands: Commands,
    target: Window | HTMLElement = window,
  ) {
    const fn = (ev: Event) => this.onKey(ev as KeyboardEvent);
    target.addEventListener('keydown', fn);
    this.off = () => target.removeEventListener('keydown', fn);
  }

  onKey(e: KeyboardEvent): void {
    if (!this.enabled || e.defaultPrevented) return;
    if (isTyping(e.target) && e.key !== 'Escape') return;
    // Let buttons handle Space/Enter themselves when focused.
    const t = e.target as HTMLElement | null;
    if (e.key === ' ' && t && (t.tagName === 'BUTTON' || t.getAttribute?.('role') === 'button')) return;
    const b = matchKey(e);
    if (!b || !this.commands.has(b.command)) return;
    e.preventDefault();
    this.commands.run(b.command, b.args);
  }

  dispose(): void {
    this.off();
  }
}
