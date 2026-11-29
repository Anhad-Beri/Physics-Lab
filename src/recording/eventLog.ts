/**
 * Event log for a take (spec 06 §5): what happened when, in recording time (paused time excluded).
 * Feeds auto chapters and thumbnail candidates.
 */
export type TakeEventType =
  | 'start'
  | 'scene'
  | 'step'
  | 'release'
  | 'card'
  | 'reveal'
  | 'replay'
  | 'layout'
  /** Total kinetic energy sample (J), every 0.5 s of sim time (thumbnail candidates). */
  | 'ke';

export interface TakeEvent {
  /** Recording time in ms. */
  t: number;
  type: TakeEventType;
  data: Record<string, unknown>;
}

export class EventLog {
  private list: TakeEvent[] = [];

  constructor(private now: () => number) {}

  clear(): void {
    this.list = [];
  }

  push(type: TakeEventType, data: Record<string, unknown> = {}, t = this.now()): void {
    const at = Math.max(0, Math.round(t));
    // Keep it sorted even if a late event arrives with an earlier time.
    let i = this.list.length;
    while (i > 0 && this.list[i - 1].t > at) i--;
    this.list.splice(i, 0, { t: at, type, data });
  }

  get events(): readonly TakeEvent[] {
    return this.list;
  }

  toJSON(): TakeEvent[] {
    return this.list.map((e) => ({ ...e, data: { ...e.data } }));
  }
}
