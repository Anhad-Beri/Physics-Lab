import type { GestureEvent } from './types';

type PointerEvt = Extract<GestureEvent, { kind: 'press' | 'move' | 'release' | 'tap' | 'hold' }>;

/** A tool receives the pinch flow when nothing earlier in the routing chain took it. */
export interface Tool {
  name: string;
  /** Return true to capture this hand's press (subsequent move/release come here). */
  press(e: Extract<GestureEvent, { kind: 'press' }>): boolean;
  move?(e: Extract<GestureEvent, { kind: 'move' }>): void;
  release?(e: Extract<GestureEvent, { kind: 'release' }>): void;
  tap?(e: Extract<GestureEvent, { kind: 'tap' }>): void;
  /** Hand vanished or tool switched mid-gesture. */
  cancel?(hand: string): void;
  /** Called every frame (previews, continuous effects). */
  update?(now: number): void;
  activate?(): void;
  deactivate?(): void;
}

/**
 * An interceptor sits before the active tool (HTML click-through, menu, caption close, cards…).
 * Returning true from press captures the hand until release.
 */
export interface Interceptor {
  name: string;
  press?(e: Extract<GestureEvent, { kind: 'press' }>): boolean;
  move?(e: Extract<GestureEvent, { kind: 'move' }>): void;
  release?(e: Extract<GestureEvent, { kind: 'release' }>): void;
  tap?(e: Extract<GestureEvent, { kind: 'tap' }>): boolean;
  hold?(e: Extract<GestureEvent, { kind: 'hold' }>): boolean;
}

export type GestureListener = (e: GestureEvent) => void;

/**
 * Routes gesture events (spec 02 §5): interceptors (HTML → menu → caption…) → active tool → fallbacks.
 * Non-pointer events (poses, commands, two-hand) go to listeners.
 */
export class InteractionController {
  tools = new Map<string, Tool>();
  interceptors: Interceptor[] = [];
  listeners: GestureListener[] = [];
  /** Tap fallbacks after the tool (equipment onTap, selection). */
  tapFallbacks: ((e: Extract<GestureEvent, { kind: 'tap' }>) => boolean)[] = [];
  holdFallbacks: ((e: Extract<GestureEvent, { kind: 'hold' }>) => boolean)[] = [];
  private active = 'grab';
  private capture = new Map<string, Interceptor | Tool>();
  /** Called when a press is captured (the recognizer stops hold detection). */
  onConsume: (hand: string) => void = () => {};

  addTool(t: Tool): void {
    this.tools.set(t.name, t);
  }

  get activeName(): string {
    return this.active;
  }

  get activeTool(): Tool | undefined {
    return this.tools.get(this.active);
  }

  setTool(name: string): void {
    if (!this.tools.has(name) || name === this.active) return;
    const prev = this.tools.get(this.active);
    for (const [hand, cap] of this.capture) {
      if (cap === prev) {
        prev?.cancel?.(hand);
        this.capture.delete(hand);
      }
    }
    prev?.deactivate?.();
    this.active = name;
    this.tools.get(name)?.activate?.();
  }

  /** Hand a running pinch to an interceptor (e.g. the menu opened by a hold takes the release). */
  captureHand(hand: string, by: Interceptor): void {
    this.capture.set(hand, by);
    this.onConsume(hand);
  }

  /** End whatever has this hand (two-hand takes over a grab). */
  cancelHand(hand: string): void {
    const c = this.capture.get(hand);
    this.capture.delete(hand);
    if (c && 'cancel' in c) c.cancel?.(hand);
  }

  isCaptured(hand: string): boolean {
    return this.capture.has(hand);
  }

  update(now: number): void {
    this.activeTool?.update?.(now);
  }

  handle(events: GestureEvent[]): void {
    for (const e of events) {
      try {
        this.route(e);
      } catch (err) {
        console.warn('[interaction] event failed', e.kind, err);
      }
    }
  }

  private route(e: GestureEvent): void {
    switch (e.kind) {
      case 'press':
        return this.press(e);
      case 'move': {
        const c = this.capture.get(e.hand);
        c?.move?.(e);
        return;
      }
      case 'release': {
        const c = this.capture.get(e.hand);
        this.capture.delete(e.hand);
        c?.release?.(e);
        return;
      }
      case 'tap':
        return this.tap(e);
      case 'hold':
        return this.hold(e);
      case 'lost': {
        const c = this.capture.get(e.hand);
        if (c && 'cancel' in c) c.cancel?.(e.hand);
        this.capture.delete(e.hand);
        for (const l of this.listeners) l(e);
        return;
      }
      default:
        for (const l of this.listeners) l(e);
    }
  }

  private press(e: Extract<GestureEvent, { kind: 'press' }>): void {
    for (const i of this.interceptors) {
      if (i.press?.(e)) {
        this.capture.set(e.hand, i);
        this.onConsume(e.hand);
        return;
      }
    }
    const tool = this.activeTool;
    if (tool?.press(e)) {
      this.capture.set(e.hand, tool);
      this.onConsume(e.hand);
    }
  }

  private tap(e: Extract<GestureEvent, { kind: 'tap' }>): void {
    for (const i of this.interceptors) if (i.tap?.(e)) return;
    this.activeTool?.tap?.(e);
    for (const f of this.tapFallbacks) if (f(e)) return;
  }

  private hold(e: Extract<GestureEvent, { kind: 'hold' }>): void {
    for (const i of this.interceptors) if (i.hold?.(e)) return;
    for (const f of this.holdFallbacks) if (f(e)) return;
  }
}

export type { PointerEvt };
