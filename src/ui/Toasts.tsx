import { useLayoutEffect, useState } from 'preact/hooks';
import type { EventBus } from '../core/events';

interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'warn' | 'error' | 'success';
  action?: { label: string; run: () => void };
}

let seq = 0;

/** Bottom-centre toasts: 3.2 s, max 3 stacked (spec 07 §6). */
export function Toasts({ bus }: { bus: EventBus }) {
  const [items, setItems] = useState<Toast[]>([]);
  // Layout effect: subscribed during render(), so toasts fired right after boot are not lost.
  useLayoutEffect(
    () =>
      bus.on('toast', (e) => {
        const t: Toast = { id: ++seq, text: e.text, kind: e.kind ?? 'info', action: e.action };
        setItems((xs) => [...xs, t].slice(-3));
        setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), e.ms ?? 3200);
      }),
    [bus],
  );
  return (
    <div class="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} class={`toast ${t.kind}`}>
          {t.text}
          {t.action && (
            <button
              type="button"
              class="toast-action"
              onClick={() => {
                t.action!.run();
                setItems((xs) => xs.filter((x) => x.id !== t.id));
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
