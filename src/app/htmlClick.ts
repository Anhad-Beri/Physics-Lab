import type { Vec } from '../core/types';
import type { Interceptor } from '../input/interaction';
import type { App } from './App';

const CLICKABLE =
  'button, a[href], input, select, textarea, label, summary, [role="button"], [role="option"], [role="switch"], [role="radio"], [data-hand-click]';

/** HTML element a hand points at (ignores the stage canvas: that's the stage's job). */
export function clickableAt(client: Vec): HTMLElement | null {
  const el = document.elementFromPoint(client.x, client.y) as HTMLElement | null;
  if (!el || el.tagName === 'CANVAS') return null;
  const c = el.closest(CLICKABLE) as HTMLElement | null;
  if (!c || (c as HTMLButtonElement).disabled) return null;
  return c;
}

/** Activate an element the way a click would (focus fields, toggle checkboxes, click buttons). */
export function activate(el: HTMLElement): void {
  if (el instanceof HTMLInputElement && (el.type === 'text' || el.type === 'number')) el.focus();
  else if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) el.focus();
  else el.click();
}

/**
 * Hand click-through (spec 07 §6): a pinch over HTML UI clicks it; hovering hands get `.hand-hover`.
 * Mouse events reach HTML natively, so only camera/fake/phone hands go through here.
 */
export function setupHtmlClick(app: App): Interceptor {
  const input = app.input!;
  const toClient = (at: Vec, client?: Vec) => client ?? input.stageToClient(at);
  const pressed = new Map<string, HTMLElement>();
  const icpt: Interceptor = {
    name: 'html',
    press(e) {
      if (e.source === 'mouse') return false;
      const el = clickableAt(toClient(e.at, e.client));
      if (!el) return false;
      pressed.set(e.hand, el);
      el.classList.add('hand-press');
      return true;
    },
    release(e) {
      const el = pressed.get(e.hand);
      pressed.delete(e.hand);
      if (!el) return;
      el.classList.remove('hand-press');
      if (e.lost) return;
      const now = clickableAt(toClient(e.at));
      if (now === el || el.contains(now)) activate(el);
    },
  };
  input.interaction.interceptors.unshift(icpt);
  let hovered = new Set<HTMLElement>();
  app.hooks.interaction.push(() => {
    const next = new Set<HTMLElement>();
    for (const f of input.frames) {
      if (f.source === 'mouse') continue;
      const el = clickableAt(toClient(f.cursor, f.client));
      if (el) next.add(el);
    }
    for (const el of hovered) if (!next.has(el)) el.classList.remove('hand-hover');
    for (const el of next) el.classList.add('hand-hover');
    hovered = next;
  });
  return icpt;
}
