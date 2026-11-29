import Matter from 'matter-js';
import { store } from '../core/store';
import type { Thing, Vec } from '../core/types';
import { defaultHitTest } from '../equipment/base';
import { getDef } from '../equipment/registry';
import type { Tool } from '../input/interaction';
import type { GestureEvent } from '../input/types';
import type { Layer } from '../render/renderer';
import type { App } from './App';

const { Vertices } = Matter;

/** Eraser circle radius for the tool (spec 03 §11); the palm-swipe gesture passes the palm width. */
export const ERASER_R = 40;
const PUFF_MS = 600;

function distToSeg(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}

/** Distance from p to a body's outline (0 inside). */
function bodyDistance(b: Matter.Body, p: Vec): number {
  let best = Infinity;
  const parts = b.parts.length > 1 ? b.parts.slice(1) : b.parts;
  for (const part of parts) {
    if (Vertices.contains(part.vertices, p)) return 0;
    const v = part.vertices;
    for (let i = 0; i < v.length; i++) best = Math.min(best, distToSeg(p, v[i], v[(i + 1) % v.length]));
  }
  return best;
}

/** Does an eraser circle at p (radius r) touch the thing's hit area? */
export function touches(t: Thing, p: Vec, r: number): boolean {
  if (t.bodies.length) return t.bodies.some((b) => bodyDistance(b, p) <= r);
  const def = getDef(t.type);
  // Body-less things (links): sample the hit test around the circle.
  const probe = (q: Vec) => !!(def?.hitTest ? def.hitTest(t, q) : defaultHitTest(t, q));
  if (probe(p)) return true;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (probe({ x: p.x + Math.cos(a) * r * 0.7, y: p.y + Math.sin(a) * r * 0.7 })) return true;
  }
  return false;
}

/** Sample a swept segment so fast sweeps don't skip things. */
function samples(a: Vec, b: Vec, r: number): Vec[] {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r * 0.5)));
  return Array.from({ length: n + 1 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / n,
    y: a.y + ((b.y - a.y) * i) / n,
  }));
}

export interface EraserFx {
  puffs: { x: number; y: number; t0: number }[];
}

/**
 * Erase along a segment: chalk strokes it touches, things whose hit area it touches (never locked
 * ones), particles via `app.eraseParticles` (water, T112). Returns how many items went.
 */
export function eraseAlong(app: App, a: Vec, b: Vec, r: number, fx?: EraserFx): number {
  const pts = samples(a, b, r);
  let n = 0;
  const strokeIds = app.chalk.near(pts, r);
  if (strokeIds.length) {
    app.beforeMutate?.('erase');
    n += app.chalk.remove(strokeIds);
  }
  const doomed = app.lab.things.filter((t) => !t.locked && pts.some((p) => touches(t, p, r)));
  for (const t of doomed) {
    const pos = getDef(t.type)?.position?.(t) ?? t.bodies[0]?.position ?? pts[0];
    if (app.selected()?.id === t.id) app.select(null);
    app.lab.remove(t.id);
    fx?.puffs.push({ x: pos.x, y: pos.y, t0: app.now });
    n++;
  }
  for (const p of pts) n += app.eraseParticles?.(p, r) ?? 0;
  if (doomed.length) store.thingVersion.value++;
  return n;
}

/** Eraser tool: pinch/mouse-drag sweeps a 40 px circle; one undo entry per sweep. */
export function setupEraser(app: App): void {
  const input = app.input!;
  const fx: EraserFx = { puffs: [] };
  const last = new Map<string, Vec>();
  const end = (hand: string) => {
    if (!last.delete(hand)) return;
    if (last.size === 0) app.history?.endGroup();
  };
  const tool: Tool = {
    name: 'eraser',
    press(e) {
      if (last.size === 0) app.history?.beginGroup();
      last.set(e.hand, e.at);
      eraseAlong(app, e.at, e.at, ERASER_R, fx);
      return true;
    },
    move(e) {
      const p = last.get(e.hand);
      if (!p) return;
      eraseAlong(app, p, e.at, ERASER_R, fx);
      last.set(e.hand, e.at);
    },
    release: (e) => end(e.hand),
    cancel: (hand) => end(hand),
    deactivate() {
      for (const h of [...last.keys()]) end(h);
    },
  };
  input.interaction.addTool(tool);
  app.drawTools?.delete('eraser');

  // Palm swipe (spec 02 §4.4, 03 §11): sweep the palm path; one undo entry per sweep.
  const sweeping = new Set<string>();
  if (app.poses) app.poses.palmAnyFacing = () => store.tool.value === 'eraser';
  input.interaction.listeners.push((e: GestureEvent) => {
    if (e.kind !== 'palmSwipe') return;
    if (e.done) {
      if (sweeping.delete(e.hand) && sweeping.size === 0 && last.size === 0) app.history?.endGroup();
      return;
    }
    if (!sweeping.has(e.hand)) {
      if (sweeping.size === 0 && last.size === 0) app.history?.beginGroup();
      sweeping.add(e.hand);
    }
    const [a, b = a] = e.path;
    eraseAlong(app, a, b, e.r ?? ERASER_R, fx);
  });

  app.addLayer({
    name: 'eraser',
    order: 127,
    enabled: () => store.tool.value === 'eraser' || fx.puffs.length > 0,
    draw(g) {
      const now = app.now;
      fx.puffs = fx.puffs.filter((p) => now - p.t0 < PUFF_MS);
      for (const p of fx.puffs) {
        const k = (now - p.t0) / PUFF_MS;
        g.save();
        g.globalAlpha = 0.5 * (1 - k);
        g.fillStyle = '#d8d2c4';
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + p.t0;
          const d = app.reducedMotion ? 14 : 10 + 40 * k;
          g.beginPath();
          g.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 8 * (1 - k * 0.5), 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
      if (store.tool.value !== 'eraser') return;
      for (const f of input.frames) {
        g.save();
        g.globalAlpha = last.has(f.id) ? 0.35 : 0.2;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(f.cursor.x, f.cursor.y, ERASER_R, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 0.7;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.stroke();
        g.restore();
      }
    },
  } satisfies Layer);
}
