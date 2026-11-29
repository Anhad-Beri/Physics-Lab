/**
 * Focus handling for every modal dialog (spec 09 §7): when a `[role=dialog][aria-modal=true]`
 * appears, focus moves into it; Tab / Shift+Tab cycle inside the topmost one; when it closes, focus
 * goes back to where it was. One generic watcher, so each dialog only needs the right ARIA.
 */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const visible = (el: HTMLElement) => !el.hidden && el.getClientRects().length > 0;

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
}

export function topDialog(doc: Document = document): HTMLElement | null {
  const all = [...doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].filter(visible);
  return all[all.length - 1] ?? null;
}

export function installFocusTrap(doc: Document = document): () => void {
  const returnTo = new Map<HTMLElement, HTMLElement | null>();
  let open = new Set<HTMLElement>();

  const sync = () => {
    const now = new Set(
      [...doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].filter(
        (d) => d.isConnected,
      ),
    );
    for (const d of now)
      if (!open.has(d)) {
        returnTo.set(d, doc.activeElement instanceof HTMLElement ? doc.activeElement : null);
        // Focus the first control (not the ✕), else the dialog itself.
        queueMicrotask(() => {
          if (!d.isConnected || d.contains(doc.activeElement)) return;
          const f = focusables(d);
          const first = f.find((el) => !/close/i.test(el.getAttribute('aria-label') ?? '')) ?? f[0];
          if (!d.hasAttribute('tabindex')) d.setAttribute('tabindex', '-1');
          (first ?? d).focus({ preventScroll: true });
        });
      }
    for (const d of open)
      if (!now.has(d)) {
        const back = returnTo.get(d);
        returnTo.delete(d);
        if (back?.isConnected && !topDialog(doc)) back.focus({ preventScroll: true });
      }
    open = now;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const d = topDialog(doc);
    if (!d) return;
    const f = focusables(d);
    if (!f.length) {
      e.preventDefault();
      d.focus();
      return;
    }
    const first = f[0];
    const last = f[f.length - 1];
    const a = doc.activeElement;
    if (!d.contains(a)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && a === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && a === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const mo = new MutationObserver(sync);
  mo.observe(doc.body, { childList: true, subtree: true });
  doc.addEventListener('keydown', onKey, true);
  sync();
  return () => {
    mo.disconnect();
    doc.removeEventListener('keydown', onKey, true);
  };
}
