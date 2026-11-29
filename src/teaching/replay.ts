/**
 * Replay ring buffer (spec 04 §2): the last 10 s at 60 Hz of every dynamic body {x, y, angle}.
 * Fixed preallocated typed arrays, so memory is bounded whatever happens on stage.
 */
export const REPLAY_SECONDS = 10;
export const REPLAY_HZ = 60;
/** Bodies recorded per frame; extras are skipped (keeps the bound). */
export const MAX_BODIES = 512;

export interface BodySample {
  key: string;
  x: number;
  y: number;
  angle: number;
}

/** Values per body sample in the float buffer. */
const F = 3;

export class ReplayBuffer {
  readonly capacity: number;
  private times: Float64Array;
  private counts: Uint16Array;
  private keys: Int32Array;
  private vals: Float32Array;
  /** Index of the oldest frame and the number of frames held. */
  private head = 0;
  private n = 0;
  private keyIds = new Map<string, number>();
  private keyNames: string[] = [];

  constructor(
    readonly seconds = REPLAY_SECONDS,
    readonly hz = REPLAY_HZ,
    readonly maxBodies = MAX_BODIES,
  ) {
    this.capacity = Math.round(seconds * hz);
    this.times = new Float64Array(this.capacity);
    this.counts = new Uint16Array(this.capacity);
    this.keys = new Int32Array(this.capacity * maxBodies);
    this.vals = new Float32Array(this.capacity * maxBodies * F);
  }

  get size(): number {
    return this.n;
  }

  /** Bytes held by the buffer (constant after construction, apart from the small key table). */
  memoryBytes(): number {
    let keyBytes = 0;
    for (const k of this.keyNames) keyBytes += k.length * 2 + 16;
    return (
      this.times.byteLength + this.counts.byteLength + this.keys.byteLength + this.vals.byteLength + keyBytes
    );
  }

  private keyId(key: string): number {
    let id = this.keyIds.get(key);
    if (id === undefined) {
      id = this.keyNames.length;
      this.keyNames.push(key);
      this.keyIds.set(key, id);
    }
    return id;
  }

  /** Append one frame (sim time in s). Overwrites the oldest frame once full. */
  record(t: number, bodies: Iterable<BodySample>): void {
    const slot = (this.head + this.n) % this.capacity;
    if (this.n === this.capacity) this.head = (this.head + 1) % this.capacity;
    else this.n++;
    this.times[slot] = t;
    let c = 0;
    const base = slot * this.maxBodies;
    for (const b of bodies) {
      if (c >= this.maxBodies) break;
      this.keys[base + c] = this.keyId(b.key);
      const v = (base + c) * F;
      this.vals[v] = b.x;
      this.vals[v + 1] = b.y;
      this.vals[v + 2] = b.angle;
      c++;
    }
    this.counts[slot] = c;
    // Keep the key table from growing forever with churned bodies.
    if (this.keyNames.length > this.maxBodies * 8) this.compactKeys();
  }

  private slotOf(i: number): number {
    return (this.head + i) % this.capacity;
  }

  /** Sim time of the i-th frame (0 = oldest). */
  timeAt(i: number): number {
    return this.times[this.slotOf(i)];
  }

  get firstTime(): number {
    return this.n ? this.timeAt(0) : 0;
  }

  get lastTime(): number {
    return this.n ? this.timeAt(this.n - 1) : 0;
  }

  /** Frame index nearest to sim time t (binary search; frames are in time order). */
  indexAt(t: number): number {
    if (!this.n) return -1;
    let lo = 0;
    let hi = this.n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.timeAt(mid) < t) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(this.timeAt(lo - 1) - t) <= Math.abs(this.timeAt(lo) - t)) return lo - 1;
    return lo;
  }

  /** All samples of frame i. */
  frame(i: number): { t: number; bodies: BodySample[] } {
    const slot = this.slotOf(i);
    const base = slot * this.maxBodies;
    const out: BodySample[] = [];
    for (let c = 0; c < this.counts[slot]; c++) {
      const v = (base + c) * F;
      out.push({
        key: this.keyNames[this.keys[base + c]],
        x: this.vals[v],
        y: this.vals[v + 1],
        angle: this.vals[v + 2],
      });
    }
    return { t: this.times[slot], bodies: out };
  }

  /** One body's sample in frame i, or null when it wasn't there. */
  sample(i: number, key: string): BodySample | null {
    const id = this.keyIds.get(key);
    if (id === undefined || i < 0 || i >= this.n) return null;
    const slot = this.slotOf(i);
    const base = slot * this.maxBodies;
    for (let c = 0; c < this.counts[slot]; c++) {
      if (this.keys[base + c] !== id) continue;
      const v = (base + c) * F;
      return { key, x: this.vals[v], y: this.vals[v + 1], angle: this.vals[v + 2] };
    }
    return null;
  }

  /**
   * Velocity estimate for a body at frame i from neighbouring samples (stage px per s, rad per s).
   * Central difference where possible.
   */
  velocity(i: number, key: string): { vx: number; vy: number; av: number } | null {
    const a = this.sample(Math.max(0, i - 1), key) ?? this.sample(i, key);
    const b = this.sample(Math.min(this.n - 1, i + 1), key) ?? this.sample(i, key);
    if (!a || !b) return null;
    const i0 = this.sample(Math.max(0, i - 1), key) ? Math.max(0, i - 1) : i;
    const i1 = this.sample(Math.min(this.n - 1, i + 1), key) ? Math.min(this.n - 1, i + 1) : i;
    const dt = this.timeAt(i1) - this.timeAt(i0);
    if (dt <= 0) return { vx: 0, vy: 0, av: 0 };
    return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt, av: (b.angle - a.angle) / dt };
  }

  /** Path of one body over frames [from, to] (trails). */
  path(key: string, from = 0, to = this.n - 1): { x: number; y: number; t: number }[] {
    const out: { x: number; y: number; t: number }[] = [];
    const id = this.keyIds.get(key);
    if (id === undefined) return out;
    // Bodies keep their position in a frame from one frame to the next, so try the last column first.
    let guess = 0;
    for (let i = Math.max(0, from); i <= Math.min(to, this.n - 1); i++) {
      const slot = this.slotOf(i);
      const base = slot * this.maxBodies;
      const count = this.counts[slot];
      let c = guess < count && this.keys[base + guess] === id ? guess : -1;
      if (c < 0)
        for (let k = 0; k < count; k++)
          if (this.keys[base + k] === id) {
            c = k;
            break;
          }
      if (c < 0) continue;
      guess = c;
      const v = (base + c) * F;
      out.push({ x: this.vals[v], y: this.vals[v + 1], t: this.times[slot] });
    }
    return out;
  }

  /** Drop frames after sim time t ("Resume from here" truncates the future). */
  truncateAfter(t: number): void {
    while (this.n && this.timeAt(this.n - 1) > t + 1e-9) this.n--;
  }

  clear(): void {
    this.head = 0;
    this.n = 0;
    this.keyIds.clear();
    this.keyNames = [];
  }

  private compactKeys(): void {
    const used = new Map<number, number>();
    const names: string[] = [];
    for (let i = 0; i < this.n; i++) {
      const slot = this.slotOf(i);
      const base = slot * this.maxBodies;
      for (let c = 0; c < this.counts[slot]; c++) {
        const old = this.keys[base + c];
        let nu = used.get(old);
        if (nu === undefined) {
          nu = names.length;
          names.push(this.keyNames[old]);
          used.set(old, nu);
        }
        this.keys[base + c] = nu;
      }
    }
    this.keyNames = names;
    this.keyIds = new Map(names.map((k, i) => [k, i]));
  }
}
