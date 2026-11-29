import type { ThingId, Vec } from './types';

/** All app events and their payloads. Add new events here so they stay typed everywhere. */
export interface EventMap {
  'thing:add': { id: ThingId; type: string };
  'thing:remove': { id: ThingId; type: string };
  'thing:change': { id: ThingId; key?: string };
  'thing:rescued': { id: ThingId; name: string };
  'scene:load': { id: string; title?: string };
  'scene:change': { index: number; id: string };
  'step:advance': { index: number; label?: string };
  'layout:change': { layout: string };
  release: { ids: ThingId[] };
  'launcher:fire': { id: ThingId };
  'clock:pause': Record<string, never>;
  'clock:resume': Record<string, never>;
  'clock:speed': { timeScale: number };
  'clock:frameStep': Record<string, never>;
  'collision:start': { a: ThingId; b: ThingId | null; speed: number };
  'record:state': { state: string; prev: string };
  'record:marker': { label: string; t: number };
  'card:show': { id: string };
  'card:reveal': { id: string };
  /** A live-class student picked an option (sent to the host as a vote). */
  'card:vote': { id: string; option: number };
  'gesture:lock': { locked: boolean };
  'gesture:pose': { pose: string; hand: number };
  'gesture:event': { kind: string; at?: Vec };
  'replay:start': Record<string, never>;
  'replay:end': Record<string, never>;
  'command:run': { text: string; ok: boolean };
  'voice:heard': { text: string; ok: boolean };
  'phone:command': { name: string };
  toast: {
    text: string;
    kind?: 'info' | 'warn' | 'error' | 'success';
    ms?: number;
    action?: { label: string; run: () => void };
  };
  'settings:change': { key: string };
  'world:change': { key: string };
  'history:change': { canUndo: boolean; canRedo: boolean };
}

export type EventName = keyof EventMap;
type Handler<K extends EventName> = (payload: EventMap[K]) => void;

export class EventBus {
  private handlers = new Map<EventName, Set<Handler<EventName>>>();
  private anyHandlers = new Set<(name: EventName, payload: unknown) => void>();

  on<K extends EventName>(name: K, h: Handler<K>): () => void {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(h as Handler<EventName>);
    return () => this.off(name, h);
  }

  once<K extends EventName>(name: K, h: Handler<K>): () => void {
    const off = this.on(name, (p) => {
      off();
      h(p);
    });
    return off;
  }

  off<K extends EventName>(name: K, h: Handler<K>): void {
    this.handlers.get(name)?.delete(h as Handler<EventName>);
  }

  onAny(h: (name: EventName, payload: unknown) => void): () => void {
    this.anyHandlers.add(h);
    return () => this.anyHandlers.delete(h);
  }

  emit<K extends EventName>(name: K, payload: EventMap[K]): void {
    const set = this.handlers.get(name);
    if (set) {
      for (const h of [...set]) {
        try {
          (h as Handler<K>)(payload);
        } catch (e) {
          console.warn(`[events] handler for ${name} threw`, e);
        }
      }
    }
    for (const h of this.anyHandlers) {
      try {
        h(name, payload);
      } catch (e) {
        console.warn('[events] any-handler threw', e);
      }
    }
  }

  clear(): void {
    this.handlers.clear();
    this.anyHandlers.clear();
  }
}

/** App-wide bus. Modules may also construct their own bus for isolation in tests. */
export const bus = new EventBus();
