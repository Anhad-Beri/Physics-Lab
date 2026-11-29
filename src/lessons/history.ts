import type { SceneJSON } from './schema';

export interface HistoryEntry {
  label: string;
  scene: SceneJSON;
  key?: string;
  t: number;
}

export interface HistoryHost {
  snapshot(): SceneJSON;
  restore(scene: SceneJSON): void;
  now(): number;
  onChange?(canUndo: boolean, canRedo: boolean): void;
}

/**
 * Snapshot undo/redo (ARCHITECTURE §9). Call `before(label)` right before a mutation: it stores the
 * scene as it was. Calls in the same synchronous task are coalesced into one entry, and so are repeated
 * calls with the same coalesce key within `coalesceMs` (slider scrubs, stepper clicks).
 */
export class History {
  private past: HistoryEntry[] = [];
  private future: HistoryEntry[] = [];
  private inBatch = false;
  /** Open group (an eraser sweep…): the first before() records, the rest are folded in. */
  private group: { recorded: boolean } | null = null;
  private restoring = false;
  constructor(
    private host: HistoryHost,
    readonly max = 100,
    readonly coalesceMs = 800,
  ) {}

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  get size(): number {
    return this.past.length;
  }
  labels(): string[] {
    return this.past.map((e) => e.label);
  }

  /** Start a gesture-long group: every mutation until endGroup() is one undo entry. */
  beginGroup(): void {
    this.group = { recorded: false };
  }

  endGroup(): void {
    this.group = null;
  }

  before(label: string, key?: string): void {
    if (this.restoring || this.inBatch) return;
    if (this.group) {
      if (this.group.recorded) return;
      this.group.recorded = true;
    }
    const now = this.host.now();
    const last = this.past[this.past.length - 1];
    if (key && last?.key === key && now - last.t < this.coalesceMs) {
      last.t = now;
      return;
    }
    this.inBatch = true;
    queueMicrotask(() => (this.inBatch = false));
    this.past.push({ label, scene: this.host.snapshot(), key, t: now });
    if (this.past.length > this.max) this.past.shift();
    this.future = [];
    this.changed();
  }

  undo(): string | null {
    const e = this.past.pop();
    if (!e) return null;
    this.future.push({ ...e, scene: this.host.snapshot() });
    this.apply(e.scene);
    return e.label;
  }

  redo(): string | null {
    const e = this.future.pop();
    if (!e) return null;
    this.past.push({ ...e, scene: this.host.snapshot() });
    this.apply(e.scene);
    return e.label;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.changed();
  }

  private apply(scene: SceneJSON): void {
    this.restoring = true;
    try {
      this.host.restore(scene);
    } finally {
      this.restoring = false;
    }
    this.changed();
  }

  private changed(): void {
    this.host.onChange?.(this.canUndo, this.canRedo);
  }
}
