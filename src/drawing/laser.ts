import type { Vec } from '../core/types';

/** Trail length (spec 03 §4: last 0.8 s). */
export const LASER_TRAIL_MS = 800;

interface Sample {
  x: number;
  y: number;
  t: number;
}

/** Per-hand laser trail buffer: samples expire after 0.8 s. Never stored in scenes. */
export class LaserTrail {
  private trails = new Map<string, Sample[]>();

  constructor(readonly lifeMs = LASER_TRAIL_MS) {}

  push(hand: string, at: Vec, now: number): void {
    let tr = this.trails.get(hand);
    if (!tr) this.trails.set(hand, (tr = []));
    const last = tr[tr.length - 1];
    if (last && last.x === at.x && last.y === at.y) last.t = now;
    else tr.push({ x: at.x, y: at.y, t: now });
  }

  /** Does this hand have a live trail (a sample within the trail life)? */
  has(hand: string, now: number): boolean {
    const tr = this.trails.get(hand);
    return !!tr?.length && now - tr[tr.length - 1].t <= this.lifeMs;
  }

  /** Drop samples older than the trail life (and empty trails). */
  expire(now: number): void {
    for (const [h, tr] of this.trails) {
      let i = 0;
      while (i < tr.length && now - tr[i].t > this.lifeMs) i++;
      if (i) tr.splice(0, i);
      if (!tr.length) this.trails.delete(h);
    }
  }

  /** Live trails with each sample's opacity (0 old → 1 newest). */
  trailsAt(now: number): { hand: string; points: (Vec & { a: number })[] }[] {
    this.expire(now);
    return [...this.trails].map(([hand, tr]) => ({
      hand,
      points: tr.map((s) => ({ x: s.x, y: s.y, a: Math.max(0, 1 - (now - s.t) / this.lifeMs) })),
    }));
  }

  get empty(): boolean {
    return this.trails.size === 0;
  }

  clear(): void {
    this.trails.clear();
  }
}

/** Bright dot + fading trail (recorded; drawn on the stage). */
export function drawLaser(
  g: CanvasRenderingContext2D,
  trails: ReturnType<LaserTrail['trailsAt']>,
  colour: string,
): void {
  g.save();
  g.lineCap = 'round';
  for (const { points } of trails) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      g.globalAlpha = b.a * 0.8;
      g.strokeStyle = colour;
      g.lineWidth = 2 + 6 * b.a;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    const head = points[points.length - 1];
    if (!head || head.a < 0.9) continue;
    g.globalAlpha = 1;
    g.shadowColor = colour;
    g.shadowBlur = 18;
    g.fillStyle = colour;
    g.beginPath();
    g.arc(head.x, head.y, 9, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(head.x, head.y, 3.5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
