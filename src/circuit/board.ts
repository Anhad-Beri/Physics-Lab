import type { Vec } from '../core/types';
import { term, type Circuit, type CircuitElement, type ElementKind } from './model';

/**
 * Circuit board (spec 01 §5.5): parts sit between grid points of a 40 px snap grid. Terminals at the
 * same grid point are connected, so wires are just parts of kind 'wire' between two grid points.
 */
export const CELL = 40;
/** Non-wire parts span two cells. */
export const PART_CELLS = 2;

export interface GP {
  x: number;
  y: number;
}

export interface Part extends CircuitElement {
  /** Terminal a (batteries: +) and b grid points. */
  a: GP;
  b: GP;
}

export interface BoardData extends Record<string, unknown> {
  /** Top-left of the board (stage px). */
  origin: Vec;
  cols: number;
  rows: number;
  parts: Part[];
  /** Selected part (props panel). */
  sel: string | null;
  /** Animate electron flow instead of conventional current. */
  electron: boolean;
  next: number;
}

export const PART_KINDS: { kind: ElementKind; label: string; icon: string }[] = [
  { kind: 'battery', label: 'Battery', icon: '🔋' },
  { kind: 'resistor', label: 'Resistor', icon: '▭' },
  { kind: 'bulb', label: 'Bulb', icon: '💡' },
  { kind: 'switch', label: 'Switch', icon: '⏻' },
  { kind: 'ammeter', label: 'Ammeter', icon: 'Ⓐ' },
  { kind: 'voltmeter', label: 'Voltmeter', icon: 'Ⓥ' },
  { kind: 'wire', label: 'Wire', icon: '─' },
];

export const DEFAULTS: Partial<Record<ElementKind, Partial<CircuitElement>>> = {
  battery: { V: 6 },
  resistor: { R: 10 },
  bulb: { R: 12, Pmax: 60 },
  switch: { closed: true },
};

export const gpKey = (p: GP) => `${p.x},${p.y}`;
export const sameGP = (a: GP, b: GP) => a.x === b.x && a.y === b.y;

export function gpToPx(d: BoardData, p: GP): Vec {
  return { x: d.origin.x + p.x * CELL, y: d.origin.y + p.y * CELL };
}

/** Nearest grid point inside the board. */
export function snap(d: BoardData, p: Vec): GP {
  return {
    x: Math.max(0, Math.min(d.cols, Math.round((p.x - d.origin.x) / CELL))),
    y: Math.max(0, Math.min(d.rows, Math.round((p.y - d.origin.y) / CELL))),
  };
}

export function inBoard(d: BoardData, p: Vec, pad = 0): boolean {
  return (
    p.x >= d.origin.x - pad &&
    p.y >= d.origin.y - pad &&
    p.x <= d.origin.x + d.cols * CELL + pad &&
    p.y <= d.origin.y + d.rows * CELL + pad
  );
}

/** The solver's view: parts plus joins between terminals that share a grid point. */
export function toCircuit(d: BoardData): Circuit {
  const at = new Map<string, string[]>();
  const add = (p: GP, t: string) => {
    const k = gpKey(p);
    const l = at.get(k);
    if (l) l.push(t);
    else at.set(k, [t]);
  };
  for (const p of d.parts) {
    add(p.a, term(p.id, 'a'));
    add(p.b, term(p.id, 'b'));
  }
  const joins: [string, string][] = [];
  for (const l of at.values()) for (let i = 1; i < l.length; i++) joins.push([l[0], l[i]]);
  return { elements: d.parts, joins };
}

/** How many terminals meet at each grid point. */
export function terminalCounts(d: BoardData): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of d.parts) for (const e of [p.a, p.b]) m.set(gpKey(e), (m.get(gpKey(e)) ?? 0) + 1);
  return m;
}

const occupied = (d: BoardData) => {
  const s = new Set<string>();
  for (const p of d.parts) {
    if (p.kind === 'wire') continue;
    s.add(gpKey(p.a));
    s.add(gpKey(p.b));
    s.add(gpKey({ x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 }));
  }
  return s;
};

/** A free horizontal two-cell slot for a new part (top-left first), or null when the board is full. */
export function freeSlot(d: BoardData): [GP, GP] | null {
  const occ = occupied(d);
  for (let y = 1; y < d.rows; y++)
    for (let x = 1; x + PART_CELLS < d.cols; x++) {
      const a = { x, y };
      const m = { x: x + 1, y };
      const b = { x: x + PART_CELLS, y };
      if (!occ.has(gpKey(a)) && !occ.has(gpKey(m)) && !occ.has(gpKey(b))) return [a, b];
    }
  return null;
}

/** Add a part (a free slot unless `a`/`b` are given). Returns it, or null when there is no room. */
export function addPart(d: BoardData, kind: ElementKind, a?: GP, b?: GP): Part | null {
  let ends: [GP, GP] | null = a && b ? [a, b] : freeSlot(d);
  if (!ends) return null;
  ends = [clampGP(d, ends[0]), clampGP(d, ends[1])];
  const p: Part = { id: `p${d.next++}`, kind, a: ends[0], b: ends[1], ...DEFAULTS[kind] };
  d.parts.push(p);
  return p;
}

export function clampGP(d: BoardData, p: GP): GP {
  return { x: Math.max(0, Math.min(d.cols, p.x)), y: Math.max(0, Math.min(d.rows, p.y)) };
}

/** Move a part by whole cells, kept on the board. */
export function shiftPart(d: BoardData, p: Part, dx: number, dy: number): void {
  const minX = Math.min(p.a.x, p.b.x);
  const maxX = Math.max(p.a.x, p.b.x);
  const minY = Math.min(p.a.y, p.b.y);
  const maxY = Math.max(p.a.y, p.b.y);
  dx = Math.max(-minX, Math.min(d.cols - maxX, dx));
  dy = Math.max(-minY, Math.min(d.rows - maxY, dy));
  p.a = { x: p.a.x + dx, y: p.a.y + dy };
  p.b = { x: p.b.x + dx, y: p.b.y + dy };
}

/** Rotate a part 90° clockwise about its centre (kept on the board). */
export function rotatePart(d: BoardData, p: Part): void {
  const c = { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 };
  const rot = (q: GP): GP => ({ x: Math.round(c.x - (q.y - c.y)), y: Math.round(c.y + (q.x - c.x)) });
  const a = rot(p.a);
  const b = rot(p.b);
  p.a = a;
  p.b = b;
  shiftPart(d, p, 0, 0);
}

/** Distance from a point to a segment. */
export function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}

export type BoardHit = { kind: 'part'; part: Part } | { kind: 'point'; gp: GP } | { kind: 'header' } | null;

/** What is under a point: a part's body, a grid point (start a wire), or the header strip (move board). */
export function boardHit(d: BoardData, p: Vec): BoardHit {
  const inX = p.x >= d.origin.x - 14 && p.x <= d.origin.x + d.cols * CELL + 14;
  if (inX && p.y >= d.origin.y - 30 && p.y < d.origin.y - 12) return { kind: 'header' };
  if (!inBoard(d, p, 14)) return null;
  const gp = snap(d, p);
  const gpx = gpToPx(d, gp);
  const nearPoint = Math.hypot(p.x - gpx.x, p.y - gpx.y) < 11;
  // Parts (not their end points): wires are thin, components are chunky.
  let best: { part: Part; dist: number } | null = null;
  for (const part of d.parts) {
    const a = gpToPx(d, part.a);
    const b = gpToPx(d, part.b);
    const dist = segDist(p, a, b);
    const r = part.kind === 'wire' ? 7 : 16;
    const atEnd = sameGP(gp, part.a) || sameGP(gp, part.b);
    // Near a grid point, wires let go (start a new wire there); components only at their ends.
    const free = nearPoint && (part.kind === 'wire' || atEnd);
    if (dist < r && !free && (!best || dist < best.dist)) best = { part, dist };
  }
  if (best) return { kind: 'part', part: best.part };
  return { kind: 'point', gp };
}

/** Is grid point p strictly inside segment a–b (collinear, not an end)? */
export function onSegment(p: GP, a: GP, b: GP): boolean {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  if (cross !== 0) return false;
  const dot = (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y);
  const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  return dot > 0 && dot < L2;
}

/**
 * Keep the wiring honest after every edit:
 *  - a wire with another part's terminal in its middle is split there (T-junctions connect);
 *  - a wire spanning exactly a component's two terminals is removed (dropping a part onto a wire
 *    inserts it in series instead of shorting it);
 *  - zero-length and duplicate wires go.
 */
export function tidyWires(d: BoardData): void {
  for (let guard = 0; guard < 200; guard++) {
    const terms = d.parts.flatMap((p) => [p.a, p.b]);
    const wi = d.parts.findIndex((w) => w.kind === 'wire' && terms.some((t) => onSegment(t, w.a, w.b)));
    if (wi < 0) break;
    const w = d.parts[wi];
    const cut = terms
      .filter((t) => onSegment(t, w.a, w.b))
      .sort((p, q) => Math.hypot(p.x - w.a.x, p.y - w.a.y) - Math.hypot(q.x - w.a.x, q.y - w.a.y))[0];
    d.parts.splice(wi, 1, { ...w, b: cut }, { ...w, id: `p${d.next++}`, a: cut });
  }
  const spans = new Set(
    d.parts.filter((p) => p.kind !== 'wire').map((p) => [gpKey(p.a), gpKey(p.b)].sort().join('|')),
  );
  const seen = new Set<string>();
  d.parts = d.parts.filter((p) => {
    if (p.kind !== 'wire') return true;
    if (sameGP(p.a, p.b)) return false;
    const k = [gpKey(p.a), gpKey(p.b)].sort().join('|');
    if (seen.has(k) || spans.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** "Simple circuit" (spec 01 §5.5): battery + switch + bulb in series. */
export function simpleCircuit(d: BoardData): void {
  const P = (kind: ElementKind, a: GP, b: GP) => addPart(d, kind, a, b);
  P('battery', { x: 2, y: 2 }, { x: 2, y: 4 });
  P('wire', { x: 2, y: 2 }, { x: 4, y: 2 });
  P('switch', { x: 4, y: 2 }, { x: 6, y: 2 });
  P('wire', { x: 6, y: 2 }, { x: 9, y: 2 });
  P('bulb', { x: 9, y: 2 }, { x: 9, y: 4 });
  P('wire', { x: 9, y: 4 }, { x: 9, y: 5 });
  P('wire', { x: 9, y: 5 }, { x: 2, y: 5 });
  P('wire', { x: 2, y: 5 }, { x: 2, y: 4 });
}
