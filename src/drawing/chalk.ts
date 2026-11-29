import type { Theme, Vec } from '../core/types';
import type { Stroke } from '../lessons/schema';
import { arrowHead } from './arrow';

/** Fade-mode strokes disappear over this long (spec 03 §3). */
export const FADE_MS = 8000;

export interface LiveStroke extends Stroke {
  /** When it was drawn or loaded (app.now ms); fade-mode strokes count from here. */
  bornAt: number;
}

let seq = 0;
export const newStrokeId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Annotation strokes (chalk, arrows): recorded, no physics, stored in `scene.strokes`. */
export class ChalkStore {
  strokes: LiveStroke[] = [];
  /** Bumped on every change (UI, tests). */
  version = 0;

  add(s: Omit<Stroke, 'id'> & { id?: string }, now: number): LiveStroke {
    const st: LiveStroke = { ...s, id: s.id ?? newStrokeId(), bornAt: now };
    this.strokes.push(st);
    this.version++;
    return st;
  }

  remove(ids: Iterable<string>): number {
    const kill = new Set(ids);
    const before = this.strokes.length;
    this.strokes = this.strokes.filter((s) => !kill.has(s.id));
    if (this.strokes.length !== before) this.version++;
    return before - this.strokes.length;
  }

  clear(): void {
    if (!this.strokes.length) return;
    this.strokes = [];
    this.version++;
  }

  load(list: readonly Stroke[], now: number): void {
    this.strokes = list.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p })), bornAt: now }));
    this.version++;
  }

  serialize(): Stroke[] {
    return this.strokes.map(({ bornAt: _b, ...s }) => ({ ...s, points: s.points.map((p) => ({ ...p })) }));
  }

  /** Opacity of a stroke now: 1 for kept strokes, linear fade over 8 s for fade-mode ones. */
  alpha(s: LiveStroke, now: number): number {
    if (s.hidden) return 0;
    if (s.persist) return 1;
    return Math.max(0, 1 - (now - s.bornAt) / FADE_MS);
  }

  /** Show / hide strokes (lesson steps). Returns how many changed. */
  setHidden(ids: Iterable<string>, hidden: boolean): number {
    const want = new Set(ids);
    let n = 0;
    for (const s of this.strokes)
      if (want.has(s.id) && !!s.hidden !== hidden) {
        if (hidden) s.hidden = true;
        else delete s.hidden;
        n++;
      }
    if (n) this.version++;
    return n;
  }

  /** Drop fully faded strokes. Returns true when something was removed. */
  expire(now: number): boolean {
    const n = this.strokes.length;
    this.strokes = this.strokes.filter((s) => s.persist || this.alpha(s, now) > 0);
    if (this.strokes.length !== n) {
      this.version++;
      return true;
    }
    return false;
  }

  /** Strokes passing within `r` px of any point of a path (eraser). */
  near(path: readonly Vec[], r: number): string[] {
    const hit: string[] = [];
    for (const s of this.strokes) {
      const rr = r + s.width / 2;
      if (s.points.some((p, i) => path.some((q) => segDist(q, p, s.points[i + 1] ?? p) <= rr)))
        hit.push(s.id);
    }
    return hit;
  }
}

function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Small deterministic PRNG so the chalk texture doesn't shimmer frame to frame. */
function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** White chalk would vanish on a light board: use the theme's text colour there. */
export function chalkColour(colour: string, theme: Theme): string {
  const light = theme.name === 'whiteboard';
  if (light && /^#f{3}(f{3})?$/i.test(colour)) return theme.text;
  return colour;
}

function path(g: CanvasRenderingContext2D, pts: readonly Vec[], jx = 0, jy = 0): void {
  g.beginPath();
  g.moveTo(pts[0].x + jx, pts[0].y + jy);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x + jx, pts[i].y + jy);
}

/** Draw one stroke: chalk texture (jitter + alpha variance) on the chalkboard theme, clean lines elsewhere. */
export function drawChalkStroke(g: CanvasRenderingContext2D, s: Stroke, theme: Theme, alpha = 1): void {
  if (s.points.length < 2 || alpha <= 0) return;
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = chalkColour(s.color, theme);
  if (theme.chalkTexture) {
    const r = rng(s.id);
    g.globalAlpha = 0.82 * alpha;
    g.lineWidth = s.width;
    path(g, s.points);
    g.stroke();
    // Two grainy passes, offset a little, thinner and fainter.
    for (let k = 0; k < 2; k++) {
      g.globalAlpha = (0.25 + r() * 0.2) * alpha;
      g.lineWidth = Math.max(1, s.width * (0.35 + r() * 0.25));
      g.setLineDash([2 + r() * 6, 1 + r() * 4]);
      path(g, s.points, (r() - 0.5) * s.width * 0.6, (r() - 0.5) * s.width * 0.6);
      g.stroke();
    }
  } else if (theme.marker) {
    // Whiteboard marker: translucent ink that darkens where it overlaps.
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.88 * alpha;
    g.lineWidth = s.width;
    path(g, s.points);
    g.stroke();
  } else {
    g.globalAlpha = alpha;
    g.lineWidth = s.width * (theme.lineBoost ?? 1);
    path(g, s.points);
    g.stroke();
  }
  if (s.kind === 'arrow') {
    const h = arrowHead(s.points, s.width);
    if (h) {
      g.setLineDash([]);
      g.globalAlpha = (theme.chalkTexture ? 0.85 : 1) * alpha;
      g.lineWidth = s.width;
      path(g, h);
      g.stroke();
    }
  }
  g.restore();
}
