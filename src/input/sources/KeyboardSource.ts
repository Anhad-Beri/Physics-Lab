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
  desc?: string;
  group?: string;
  /** Duplicate binding, not listed in the cheat sheet. */
  hidden?: boolean;
  /** Sent by common presentation clickers. */
  clicker?: boolean;
}

/** Keyboard map (spec 02 §6) + presentation clicker keys (PageDown/PageUp/arrows/B). */
export const KEYMAP: KeyBinding[] = [
  { key: ' ', command: 'release', label: 'Space', desc: 'Release / fire / reveal', group: 'Experiment' },
  { key: 'p', command: 'pause', label: 'P', desc: 'Pause / resume time', group: 'Time' },
  { key: 's', command: 'slowmo', label: 'S', desc: 'Slow motion 1 → 0.5 → 0.25 → 0.1', group: 'Time' },
  { key: '.', command: 'frameStep', label: '.', desc: 'Frame step (while paused)', group: 'Time' },
  { key: 'q', command: 'replay', label: 'Q', desc: 'Instant replay', group: 'Time' },
  { key: 'z', shift: true, command: 'redo', label: 'Shift+Z', desc: 'Redo', group: 'Edit' },
  { key: 'z', command: 'undo', label: 'Z', desc: 'Undo', group: 'Edit' },
  { key: 'y', ctrl: true, command: 'redo', label: 'Ctrl+Y', hidden: true },
  { key: 'z', ctrl: true, shift: true, command: 'redo', label: 'Ctrl+Shift+Z', hidden: true },
  { key: 'z', ctrl: true, command: 'undo', label: 'Ctrl+Z', hidden: true },
  { key: 'r', ctrl: true, command: 'record', label: 'Ctrl+R', desc: 'Record / stop', group: 'Recording' },
  { key: 'F9', command: 'record', label: 'F9', desc: 'Record / stop', group: 'Recording' },
  { key: 'r', command: 'reset', label: 'R', desc: 'Reset scene', group: 'Edit' },
  { key: 'Delete', command: 'delete', label: 'Del', desc: 'Delete selection', group: 'Edit' },
  { key: 'Backspace', command: 'delete', label: 'Backspace', hidden: true },
  {
    key: 'ArrowRight',
    command: 'next',
    label: '→',
    desc: 'Next step / scene',
    group: 'Lesson',
    clicker: true,
  },
  {
    key: 'PageDown',
    command: 'next',
    label: 'PageDown',
    desc: 'Next step / scene',
    group: 'Lesson',
    clicker: true,
  },
  {
    key: 'ArrowLeft',
    command: 'prev',
    label: '←',
    desc: 'Previous step / scene',
    group: 'Lesson',
    clicker: true,
  },
  {
    key: 'PageUp',
    command: 'prev',
    label: 'PageUp',
    desc: 'Previous step / scene',
    group: 'Lesson',
    clicker: true,
  },
  {
    key: 'b',
    command: 'blank',
    label: 'B',
    desc: 'Blank stage (teacher only)',
    group: 'Lesson',
    clicker: true,
  },
  { key: 'e', command: 'menu', label: 'E', desc: 'Equipment menu at cursor', group: 'Tools' },
  { key: 'd', command: 'drawCycle', label: 'D', desc: 'Draw tool cycle', group: 'Tools' },
  { key: 'c', command: 'tool', args: { tool: 'chalk' }, label: 'C', desc: 'Chalk', group: 'Tools' },
  { key: 'x', command: 'tool', args: { tool: 'eraser' }, label: 'X', desc: 'Eraser', group: 'Tools' },
  { key: 'm', command: 'tool', args: { tool: 'measure' }, label: 'M', desc: 'Measure ruler', group: 'Tools' },
  { key: 'u', command: 'undoSnap', label: 'U', desc: 'Undo shape snap (keep the drawing)', group: 'Tools' },
  { key: 'l', command: 'lock', label: 'L', desc: 'Gesture lock', group: 'Tools' },
  { key: 'g', command: 'graph', label: 'G', desc: 'Graphs for the selection', group: 'Teaching' },
  { key: 'f', command: 'fbd', label: 'F', desc: 'Free-body diagram', group: 'Teaching' },
  { key: 't', command: 'trails', label: 'T', desc: 'Motion trails', group: 'Teaching' },
  { key: 'w', command: 'stopwatch', label: 'W', desc: 'Stopwatch', group: 'Teaching' },
  { key: '+', command: 'zoomIn', label: '+', desc: 'Zoom in (spotlight)', group: 'View' },
  { key: '=', command: 'zoomIn', label: '=', hidden: true },
  { key: '-', command: 'zoomOut', label: '-', desc: 'Zoom out', group: 'View' },
  { key: '0', command: 'zoomReset', label: '0', desc: 'Reset zoom', group: 'View' },
  { key: '[', command: 'toggleSidebar', label: '[', desc: 'Show / hide side panel', group: 'View' },
  { key: '/', command: 'commandBar', label: '/', desc: 'Focus the command bar', group: 'View' },
  { key: ',', command: 'settings', label: ',', desc: 'Settings', group: 'View' },
  { key: '?', command: 'help', label: '?', desc: 'This cheat sheet', group: 'View' },
  { key: 'h', command: 'help', label: 'H', hidden: true },
  { key: 'n', command: 'notes', label: 'N', desc: 'Speaker notes (never recorded)', group: 'Lesson' },
  {
    key: 'Escape',
    command: 'escape',
    label: 'Esc',
    desc: 'Close menu / deselect / grab tool',
    group: 'View',
    clicker: true,
  },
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
    const inDialog = !!(e.target as HTMLElement | null)?.closest?.('[role="dialog"],[role="alertdialog"]');
    // Function keys never type text, so F9 (record / stop) works from any field.
    const fKey = /^F\d{1,2}$/.test(e.key);
    if (isTyping(e.target) && !fKey && !(e.key === 'Escape' && inDialog)) {
      // Esc in a field leaves the field first (keyboard users then reach the stage keys);
      // inside a dialog it closes the dialog (below).
      if (e.key === 'Escape') {
        (e.target as HTMLElement).blur();
        e.preventDefault();
      }
      return;
    }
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
