import type { Vec } from '../../core/types';
import type { HandFrame, HandSource } from '../types';

/**
 * Mouse and touch as a "hand": pinchRatio 0 while the button is down, 1 otherwise, so the same gesture
 * recognizer works. Right-click opens the menu immediately (secondary press).
 */
export class MouseSource implements HandSource {
  readonly kind = 'mouse' as const;
  private client: Vec | null = null;
  private down = false;
  private secondary = false;
  private touch = false;
  private inside = false;
  /** A press that started since the last poll (so a fast click is never missed). */
  private latched = false;
  private disposers: (() => void)[] = [];

  constructor(
    el: HTMLElement,
    private toStage: (client: Vec) => Vec,
  ) {
    const on = <K extends keyof HTMLElementEventMap>(
      t: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      target: HTMLElement | Window = el,
    ) => {
      target.addEventListener(t, fn as EventListener, { passive: false });
      this.disposers.push(() => target.removeEventListener(t, fn as EventListener));
    };
    on('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.client = { x: e.clientX, y: e.clientY };
      this.down = true;
      this.latched = true;
      this.secondary = e.button === 2;
      this.touch = e.pointerType === 'touch';
      this.inside = true;
      el.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    on('pointermove', (e) => {
      this.client = { x: e.clientX, y: e.clientY };
      this.touch = e.pointerType === 'touch';
      this.inside = true;
    });
    on('pointerup', (e) => {
      this.client = { x: e.clientX, y: e.clientY };
      this.down = false;
      if (!this.latched) this.secondary = false;
      if (e.pointerType === 'touch') this.inside = false;
    });
    on('pointercancel', () => {
      this.down = false;
      this.secondary = false;
    });
    on('pointerleave', () => {
      if (!this.down) this.inside = false;
    });
    on('contextmenu', (e) => e.preventDefault());
  }

  poll(): HandFrame[] {
    if (!this.client || (!this.inside && !this.down)) return [];
    const cursor = this.toStage(this.client);
    const down = this.down || this.latched;
    this.latched = false;
    const secondary = down && this.secondary;
    if (!this.down) this.secondary = false;
    return [
      {
        id: 'mouse',
        source: this.touch ? 'touch' : 'mouse',
        cursor,
        client: { ...this.client },
        pinchRatio: down ? 0 : 1,
        confidence: 1,
        secondary,
      },
    ];
  }

  dispose(): void {
    for (const d of this.disposers) d();
  }
}
