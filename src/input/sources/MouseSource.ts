import type { Vec } from '../../core/types';
import type { HandFrame, HandSource } from '../types';

/**
 * Mouse and touch as a "hand": pinchRatio 0 while the button is down, 1 otherwise, so the same gesture
 * recognizer works. Right-click opens the menu immediately (secondary press). A second finger on a
 * touch screen is a second "hand" (`touch2`), so two-finger touch is a two-hand gesture (spec 08 §3).
 */
export class MouseSource implements HandSource {
  readonly kind = 'mouse' as const;
  private client: Vec | null = null;
  private down = false;
  private secondary = false;
  private touch = false;
  private inside = false;
  /** Client point of a press that started since the last poll. */
  private pressClient: { x: number; y: number } | null = null;
  /** A press that started since the last poll (so a fast click is never missed). */
  private latched = false;
  private disposers: (() => void)[] = [];
  private primaryId: number | null = null;
  /** The second touch finger. */
  private second: { id: number; client: Vec; down: boolean; latched: boolean } | null = null;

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
      if (e.pointerType === 'touch' && this.down && this.touch && e.pointerId !== this.primaryId) {
        if (!this.second || !this.second.down)
          this.second = {
            id: e.pointerId,
            client: { x: e.clientX, y: e.clientY },
            down: true,
            latched: true,
          };
        el.setPointerCapture?.(e.pointerId);
        e.preventDefault();
        return;
      }
      this.primaryId = e.pointerId;
      this.client = { x: e.clientX, y: e.clientY };
      this.pressClient = { ...this.client };
      this.down = true;
      this.latched = true;
      this.secondary = e.button === 2;
      this.touch = e.pointerType === 'touch';
      this.inside = true;
      el.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    on('pointermove', (e) => {
      if (this.second && e.pointerId === this.second.id) {
        this.second.client = { x: e.clientX, y: e.clientY };
        return;
      }
      if (this.down && this.primaryId !== null && e.pointerId !== this.primaryId) return;
      this.client = { x: e.clientX, y: e.clientY };
      this.touch = e.pointerType === 'touch';
      this.inside = true;
    });
    on('pointerup', (e) => {
      if (this.second && e.pointerId === this.second.id) {
        this.second.client = { x: e.clientX, y: e.clientY };
        this.second.down = false;
        return;
      }
      if (this.primaryId !== null && e.pointerId !== this.primaryId) return;
      this.client = { x: e.clientX, y: e.clientY };
      this.down = false;
      if (!this.latched) this.secondary = false;
      if (e.pointerType === 'touch') this.inside = false;
    });
    on('pointercancel', (e) => {
      if (this.second && e.pointerId === this.second.id) {
        this.second.down = false;
        return;
      }
      this.down = false;
      this.secondary = false;
    });
    on('pointerleave', () => {
      if (!this.down) this.inside = false;
    });
    on('contextmenu', (e) => e.preventDefault());
  }

  poll(): HandFrame[] {
    const two = this.pollSecond();
    if (!this.client || (!this.inside && !this.down)) return two;
    // The poll that first sees a press reports where it went down, not where a move since took it.
    const at = this.pressClient ?? this.client;
    this.pressClient = null;
    const cursor = this.toStage(at);
    const down = this.down || this.latched;
    this.latched = false;
    const secondary = down && this.secondary;
    if (!this.down) this.secondary = false;
    return [
      {
        id: 'mouse',
        source: this.touch ? 'touch' : 'mouse',
        cursor,
        client: { ...at },
        pinchRatio: down ? 0 : 1,
        confidence: 1,
        secondary,
      },
      ...two,
    ];
  }

  private pollSecond(): HandFrame[] {
    const t = this.second;
    if (!t) return [];
    const down = t.down || t.latched;
    t.latched = false;
    if (!t.down) this.second = null;
    if (!down) return [];
    return [
      {
        id: 'touch2',
        source: 'touch',
        cursor: this.toStage(t.client),
        client: { ...t.client },
        pinchRatio: 0,
        confidence: 1,
      },
    ];
  }

  dispose(): void {
    for (const d of this.disposers) d();
  }
}
