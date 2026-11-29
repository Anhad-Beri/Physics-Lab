import type { EquipCtx, EquipmentDef, Hit, PropDef, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, STAGE_W } from '../core/units';
import {
  CELL,
  PART_KINDS,
  addPart,
  boardHit,
  gpToPx,
  rotatePart,
  shiftPart,
  simpleCircuit,
  snap,
  tidyWires,
  toCircuit,
  type BoardData,
  type Part,
} from '../circuit/board';
import { advanceCharges, drawBoard, partCentre } from '../circuit/drawBoard';
import { blowBulbs, solveCircuit, type CircuitSolution } from '../circuit/mna';
import type { ElementKind } from '../circuit/model';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

const bd = (t: Thing): BoardData => t.data as BoardData;
/** Latest solution and charge phases (runtime). */
const SOL = new WeakMap<Thing, CircuitSolution>();
const PHASE = new WeakMap<Thing, Map<string, number>>();
/** The wire being drawn by a grab (runtime). */
const DRAWING = new WeakMap<Thing, string>();

export const solutionOf = (t: Thing): CircuitSolution | undefined => SOL.get(t);
const partById = (d: BoardData, id: string | null) => d.parts.find((p) => p.id === id);

/** Solve now (props and drags call it too, so readouts never lag a frame). */
export function resolveBoard(
  t: Thing,
  ctx?: { bus?: { emit(e: string, p: unknown): void } },
): CircuitSolution {
  const d = bd(t);
  const c = toCircuit(d);
  let s = solveCircuit(c);
  const blown = blowBulbs(c, s);
  if (blown.length) {
    s = solveCircuit(c);
    ctx?.bus?.emit('circuit:blown', { id: t.id, parts: blown });
  }
  SOL.set(t, s);
  return s;
}

const PART_PROPS: Partial<Record<ElementKind, PropDef[]>> = {
  battery: [
    { key: 'part.V', label: 'Voltage', unit: 'V', kind: 'number', min: 1.5, max: 24, step: 0.5 },
    { key: 'part.flip', label: '⇅ Flip polarity', kind: 'action' },
  ],
  resistor: [
    { key: 'part.R', label: 'Resistance', unit: 'Ω', kind: 'number', min: 0.5, max: 1000, step: 0.5 },
  ],
  bulb: [
    { key: 'part.R', label: 'Resistance', unit: 'Ω', kind: 'number', min: 0.5, max: 1000, step: 0.5 },
    { key: 'part.Pmax', label: 'Max power', unit: 'W', kind: 'number', min: 1, max: 200, step: 1 },
  ],
  switch: [{ key: 'part.closed', label: 'Closed', kind: 'toggle' }],
};

const BOARD_PROPS: PropDef[] = [
  ...PART_KINDS.filter((k) => k.kind !== 'wire').map((k): PropDef => ({
    key: `add.${k.kind}`,
    label: `${k.icon} Add ${k.label.toLowerCase()}`,
    kind: 'action',
  })),
  { key: 'electron', label: 'Show electron flow', kind: 'toggle' },
];

const board: EquipmentDef = {
  type: 'circuit',
  label: 'Circuit board',
  icon: '⚡',
  category: 'electricity',
  synonyms: ['circuit', 'circuit board', 'electric circuit', 'breadboard', 'circuits'],
  hint: 'Drag between grid points to draw wires; drag parts to move them; tap a switch to flip it.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const cols = clamp(num(params.cols, 12), 4, 30);
    const rows = clamp(num(params.rows, 7), 3, 18);
    const W = cols * CELL;
    const H = rows * CELL;
    const d: BoardData = {
      origin: (params.origin as Vec | undefined) ?? {
        x: clamp(Math.round(at.x - W / 2), 20, STAGE_W - W - 20),
        y: clamp(Math.round(at.y - H / 2), 40, GROUND_Y - H - 20),
      },
      cols,
      rows,
      parts: Array.isArray(params.parts) ? (JSON.parse(JSON.stringify(params.parts)) as Part[]) : [],
      sel: null,
      electron: params.electron === true,
      next: num(params.next, 1),
    };
    if (!Array.isArray(params.parts) && params.preset === 'simple') simpleCircuit(d);
    tidyWires(d);
    const t = makeThing(ctx, 'circuit', 'Circuit', d);
    resolveBoard(t);
    return t;
  },
  serialize: (t) => {
    const d = bd(t);
    return baseSerialize(t, {
      origin: d.origin,
      cols: d.cols,
      rows: d.rows,
      parts: d.parts,
      electron: d.electron,
      next: d.next,
    });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(board.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    const s = resolveBoard(t);
    const ph = PHASE.get(t) ?? new Map<string, number>();
    advanceCharges(bd(t), s, ph, dt);
    PHASE.set(t, ph);
  },
  hitTest(t, p): Hit | null {
    const h = boardHit(bd(t), p);
    if (!h) return null;
    if (h.kind === 'header') return { thing: t, point: p, part: 'board' };
    if (h.kind === 'part') return { thing: t, point: p, part: `part:${h.part.id}` };
    return { thing: t, point: p, part: `point:${h.gp.x},${h.gp.y}` };
  },
  partAt(t, part) {
    const d = bd(t);
    if (part.startsWith('part:')) {
      const p = partById(d, part.slice(5));
      if (p) return partCentre(d, p);
    }
    if (part.startsWith('point:')) {
      const [x, y] = part.slice(6).split(',').map(Number);
      return gpToPx(d, { x, y });
    }
    return d.origin;
  },
  onGrabStart(t, part) {
    const d = bd(t);
    if (part?.startsWith('point:')) {
      // Start a wire at this grid point.
      const [x, y] = part.slice(6).split(',').map(Number);
      const w = addPart(d, 'wire', { x, y }, { x, y });
      if (w) DRAWING.set(t, w.id);
    } else if (part?.startsWith('part:')) d.sel = part.slice(5);
  },
  moveTo(t, p, part) {
    const d = bd(t);
    if (!part || part === 'board') {
      d.origin = {
        x: clamp(Math.round(p.x), 20, STAGE_W - d.cols * CELL - 20),
        y: clamp(Math.round(p.y), 40, GROUND_Y - d.rows * CELL - 20),
      };
      return;
    }
    if (part.startsWith('point:')) {
      const w = partById(d, DRAWING.get(t) ?? null);
      if (w) w.b = snap(d, p);
    } else if (part.startsWith('part:')) {
      const q = partById(d, part.slice(5));
      if (!q) return;
      const c = partCentre(d, q);
      const dx = Math.round((p.x - c.x) / CELL);
      const dy = Math.round((p.y - c.y) / CELL);
      if (dx || dy) shiftPart(d, q, dx, dy);
    }
    resolveBoard(t);
  },
  onGrabEnd(t, part) {
    if (part?.startsWith('point:') || part?.startsWith('part:')) {
      DRAWING.delete(t);
      tidyWires(bd(t));
      resolveBoard(t);
    }
  },
  onTap(t, hit) {
    const d = bd(t);
    const id = hit.part?.startsWith('part:') ? hit.part.slice(5) : null;
    d.sel = id;
    const p = partById(d, id);
    if (p?.kind === 'switch') {
      p.closed = !p.closed;
      resolveBoard(t);
    }
    return false; // the board is selected too (props panel)
  },
  draw(c, t, rc) {
    drawBoard(c, bd(t), SOL.get(t) ?? null, rc, PHASE.get(t) ?? new Map(), rc.selectedId === t.id);
  },
  props: BOARD_PROPS,
  propsFor(t) {
    const p = partById(bd(t), bd(t).sel);
    if (!p) return BOARD_PROPS;
    const extra: PropDef[] = [...(PART_PROPS[p.kind] ?? [])];
    if (p.kind === 'bulb' && p.blown)
      extra.push({ key: 'part.replace', label: '💡 Replace bulb', kind: 'action' });
    if (p.kind !== 'wire') extra.push({ key: 'part.rotate', label: '↻ Rotate', kind: 'action' });
    extra.push({ key: 'part.delete', label: '🗑 Remove part', kind: 'action' });
    extra.push({ key: 'part.done', label: '← Board', kind: 'action' });
    return extra;
  },
  getProp(t, key) {
    const d = bd(t);
    if (key === 'electron') return d.electron;
    if (key.startsWith('part.')) {
      const p = partById(d, d.sel);
      return p ? (p as unknown as Record<string, unknown>)[key.slice(5)] : undefined;
    }
    return undefined;
  },
  setProp(t, key, value) {
    const d = bd(t);
    if (key === 'electron') d.electron = Boolean(value);
    else if (key.startsWith('add.')) {
      const p = addPart(d, key.slice(4) as ElementKind);
      if (p) d.sel = p.id;
    } else if (key.startsWith('part.')) {
      const p = partById(d, d.sel);
      const k = key.slice(5);
      if (!p) return;
      if (k === 'V') p.V = clamp(Number(value), 1.5, 24);
      else if (k === 'R') p.R = clamp(Number(value), 0.5, 1000);
      else if (k === 'Pmax') p.Pmax = clamp(Number(value), 1, 200);
      else if (k === 'closed') p.closed = Boolean(value);
      else if (k === 'flip') [p.a, p.b] = [p.b, p.a];
      else if (k === 'replace') p.blown = false;
      else if (k === 'rotate') rotatePart(d, p);
      else if (k === 'delete') {
        d.parts = d.parts.filter((q) => q !== p);
        d.sel = null;
      } else if (k === 'done') d.sel = null;
    }
    tidyWires(d);
    resolveBoard(t);
  },
  readout(t, rc) {
    const d = bd(t);
    const s = SOL.get(t);
    if (!s) return [];
    const p = partById(d, d.sel);
    if (p) {
      const r = s.elements.get(p.id);
      if (!r) return [];
      const name = PART_KINDS.find((k) => k.kind === p.kind)?.label ?? p.kind;
      return [
        `${name}: I = ${rc.fmt(Math.abs(r.I), 'A')}`,
        `V = ${rc.fmt(Math.abs(r.V), 'V')}  ·  P = ${rc.fmt(Math.abs(r.P), 'W')}`,
      ];
    }
    const bats = d.parts.filter((q) => q.kind === 'battery');
    const lines = bats.map(
      (b, i) =>
        `Battery${bats.length > 1 ? ` ${i + 1}` : ''}: ${b.V} V, I = ${rc.fmt(Math.abs(s.elements.get(b.id)?.I ?? 0), 'A')}`,
    );
    if (s.short) lines.push('⚠ short circuit');
    return lines.length ? lines : ['Add a battery to power the circuit'];
  },
  position: (t) => {
    const d = bd(t);
    return { x: d.origin.x + (d.cols * CELL) / 2, y: d.origin.y + (d.rows * CELL) / 2 };
  },
  radius: (t) => (Math.max(bd(t).cols, bd(t).rows) * CELL) / 2,
};

register(board);
