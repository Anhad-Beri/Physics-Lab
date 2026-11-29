/** Acceleration window (spec 04 §4): finite difference of velocity over 5 steps. */
export const ACCEL_WINDOW = 5;
/** Matter velocity (px/step) → m/s. */
const MS = 60 / 100;

/** Per-body velocity history → smoothed acceleration in m/s² (screen axes: +y down). */
export class AccelTracker {
  private hist = new Map<string, { x: number; y: number }[]>();

  /** Record this step's velocity (px/step) for a body key. */
  push(key: string, vx: number, vy: number): void {
    let h = this.hist.get(key);
    if (!h) this.hist.set(key, (h = []));
    h.push({ x: vx, y: vy });
    if (h.length > ACCEL_WINDOW + 1) h.shift();
  }

  /** Acceleration (m/s²), or null until the window is full. */
  accel(key: string, dt = 1 / 60): { ax: number; ay: number } | null {
    const h = this.hist.get(key);
    if (!h || h.length < ACCEL_WINDOW + 1) return null;
    const a = h[0];
    const b = h[h.length - 1];
    const T = ACCEL_WINDOW * dt;
    return { ax: ((b.x - a.x) * MS) / T, ay: ((b.y - a.y) * MS) / T };
  }

  /** Forget bodies that are gone (keys not in `live`). */
  prune(live: Set<string>): void {
    for (const k of this.hist.keys()) if (!live.has(k)) this.hist.delete(k);
  }

  clear(): void {
    this.hist.clear();
  }
}

/** Arrow scales (spec 04 §4). */
export const V_PX_PER_MS = 18;
export const A_PX_PER_MS2 = 12;
