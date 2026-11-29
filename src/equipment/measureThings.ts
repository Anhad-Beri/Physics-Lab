import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { dist } from '../core/math';
import { angleDeg, arcOf, distM, fmtDist, rulerTicks, snapPoint } from '../teaching/measure';
import { MAX_READINGS, crossing, twoGate, type GateReading } from '../teaching/gates';
import { velocityNow } from '../physics/velocity';
import { STEP_S } from '../core/units';
import { makeThing } from './base';
import { register } from './registry';

/** Rulers and protractors: lightweight body-less things (spec 04 §9). */
const CTX = new WeakMap<Thing, EquipCtx>();
const END_R = 14;
const LINE_R = 10;

const pt = (v: unknown, fb: Vec): Vec =>
  v && typeof v === 'object' && Number.isFinite((v as Vec).x) && Number.isFinite((v as Vec).y)
    ? { x: (v as Vec).x, y: (v as Vec).y }
    : { ...fb };

function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}

/** Snap a dragged point to things (not measurement tools themselves). */
function snapIn(t: Thing, p: Vec): Vec {
  const ctx = CTX.get(t);
  if (!ctx) return p;
  return snapPoint(p, ctx.allThings(), undefined, t.id).p;
}

const font = (rc: { bigText: boolean }, w = 600) =>
  `${w} ${rc.bigText ? 17 : 12.5}px ui-monospace, Menlo, Consolas, monospace`;

function serializeMeasure(t: Thing, keys: string[]): SerializedThing {
  const p = MEASURE_POS(t);
  const data: Record<string, unknown> = {};
  for (const k of keys)
    data[k] = {
      x: Math.round((t.data[k] as Vec).x * 100) / 100,
      y: Math.round((t.data[k] as Vec).y * 100) / 100,
    };
  const s: SerializedThing = {
    id: t.id,
    type: t.type,
    name: t.name,
    x: p.x,
    y: p.y,
    angle: 0,
    vx: 0,
    vy: 0,
    data,
  };
  if (t.hidden) s.hidden = true;
  if (t.locked) s.locked = true;
  return s;
}

function MEASURE_POS(t: Thing): Vec {
  if (t.type === 'protractor') return { ...(t.data.v as Vec) };
  const a = t.data.a as Vec;
  const b = t.data.b as Vec;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function translate(t: Thing, keys: string[], to: Vec): void {
  const p = MEASURE_POS(t);
  const dx = to.x - p.x;
  const dy = to.y - p.y;
  for (const k of keys) {
    const q = t.data[k] as Vec;
    t.data[k] = { x: q.x + dx, y: q.y + dy };
  }
}

function makeMeasureDef(
  type: 'ruler' | 'protractor' | 'gate',
  keys: string[],
  extra: Pick<EquipmentDef, 'label' | 'icon' | 'draw' | 'readout'> & Pick<Partial<EquipmentDef>, 'postStep'>,
): EquipmentDef {
  const def: EquipmentDef = {
    type,
    category: 'draw',
    synonyms:
      type === 'ruler'
        ? ['ruler', 'tape measure', 'measure']
        : type === 'gate'
          ? ['speed gate', 'light gate', 'photogate']
          : ['protractor', 'angle'],
    menu: false,
    layer: 'front',
    ...extra,
    create(ctx, at, params = {}) {
      const d: Record<string, unknown> = {};
      const fb: Record<string, Vec> =
        type === 'ruler'
          ? { a: { x: at.x - 100, y: at.y }, b: { x: at.x + 100, y: at.y } }
          : type === 'gate'
            ? { a: { x: at.x, y: at.y - 60 }, b: { x: at.x, y: at.y + 60 } }
            : { v: { ...at }, p1: { x: at.x + 150, y: at.y }, p2: { x: at.x + 120, y: at.y - 90 } };
      for (const k of keys) d[k] = pt(params[k], fb[k]);
      const t = makeThing(ctx, type, extra.label, d);
      CTX.set(t, ctx);
      return t;
    },
    serialize: (t) => serializeMeasure(t, keys),
    deserialize(ctx, s) {
      const t = def.create(ctx, { x: s.x, y: s.y }, s.data);
      t.id = s.id;
      t.name = s.name;
      t.hidden = s.hidden;
      t.locked = s.locked;
      return t;
    },
    hitTest(t, p): Hit | null {
      for (const k of keys) if (dist(p, t.data[k] as Vec) < END_R) return { thing: t, point: p, part: k };
      const base = type === 'protractor' ? (t.data.v as Vec) : (t.data.a as Vec);
      const ends = type === 'protractor' ? [t.data.p1 as Vec, t.data.p2 as Vec] : [t.data.b as Vec];
      for (const e of ends) if (segDist(p, base, e) < LINE_R) return { thing: t, point: p };
      return null;
    },
    position: (t) => MEASURE_POS(t),
    partAt: (t, part) => ({ ...(t.data[part] as Vec) }),
    moveTo(t, p, part) {
      if (part && keys.includes(part)) t.data[part] = snapIn(t, p);
      else translate(t, keys, p);
    },
    props: [],
    getProp: () => undefined,
    setProp: () => undefined,
  };
  return def;
}

const ruler = makeMeasureDef('ruler', ['a', 'b'], {
  label: 'Ruler',
  icon: '📏',
  draw(g, t, rc) {
    const a = t.data.a as Vec;
    const b = t.data.b as Vec;
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
    const c = rc.theme.accent2;
    g.save();
    g.strokeStyle = c;
    g.fillStyle = c;
    g.lineWidth = 2.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    g.lineWidth = 1.5;
    g.beginPath();
    for (const tk of rulerTicks(a, b)) {
      const h = tk.major === 2 ? 14 : tk.major === 1 ? 10 : 6;
      g.moveTo(tk.p.x, tk.p.y);
      g.lineTo(tk.p.x + n.x * h, tk.p.y + n.y * h);
    }
    g.stroke();
    for (const e of [a, b]) {
      g.beginPath();
      g.arc(e.x, e.y, 4.5, 0, Math.PI * 2);
      g.fill();
    }
    const mid = { x: (a.x + b.x) / 2 - n.x * 16, y: (a.y + b.y) / 2 - n.y * 16 };
    g.font = font(rc, 700);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const label = fmtDist(distM(a, b));
    const w = g.measureText(label).width + 12;
    g.fillStyle = rc.theme.panel;
    g.fillRect(mid.x - w / 2, mid.y - 11, w, 22);
    g.fillStyle = c;
    g.fillText(label, mid.x, mid.y);
    g.restore();
  },
  readout: (t) => [`d = ${fmtDist(distM(t.data.a as Vec, t.data.b as Vec))}`],
});

export function drawProtractor(
  g: CanvasRenderingContext2D,
  v: Vec,
  p1: Vec,
  p2: Vec | null,
  rc: { theme: { accent2: string; panel: string }; bigText: boolean },
): void {
  const c = rc.theme.accent2;
  g.save();
  g.strokeStyle = c;
  g.fillStyle = c;
  g.lineWidth = 2.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(p1.x, p1.y);
  g.lineTo(v.x, v.y);
  if (p2) g.lineTo(p2.x, p2.y);
  g.stroke();
  g.beginPath();
  g.arc(v.x, v.y, 4.5, 0, Math.PI * 2);
  g.fill();
  if (p2) {
    const { start, sweep } = arcOf(v, p1, p2);
    const R = Math.min(
      48,
      0.6 * Math.min(Math.hypot(p1.x - v.x, p1.y - v.y), Math.hypot(p2.x - v.x, p2.y - v.y)),
    );
    g.lineWidth = 2;
    g.beginPath();
    g.arc(v.x, v.y, Math.max(16, R), start, start + sweep, sweep < 0);
    g.stroke();
    const mid = start + sweep / 2;
    const lx = v.x + Math.cos(mid) * (Math.max(16, R) + 26);
    const ly = v.y + Math.sin(mid) * (Math.max(16, R) + 26);
    g.font = font(rc, 700);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const label = `${angleDeg(v, p1, p2).toFixed(1)}°`;
    const w = g.measureText(label).width + 12;
    g.fillStyle = rc.theme.panel;
    g.fillRect(lx - w / 2, ly - 11, w, 22);
    g.fillStyle = c;
    g.fillText(label, lx, ly);
  }
  g.restore();
}

const protractor = makeMeasureDef('protractor', ['v', 'p1', 'p2'], {
  label: 'Protractor',
  icon: '📐',
  draw(g, t, rc) {
    drawProtractor(g, t.data.v as Vec, t.data.p1 as Vec, t.data.p2 as Vec, rc);
  },
  readout: (t) => [`θ = ${angleDeg(t.data.v as Vec, t.data.p1 as Vec, t.data.p2 as Vec).toFixed(1)}°`],
});

// ───── Speed gate (spec 04 §9) ─────

interface GateRuntime {
  /** Previous end-of-step position + velocity (px, px/step) per body id. */
  prev: Map<number, { x: number; y: number; vx: number; vy: number }>;
  readings: GateReading[];
  /** Two-gate result shown on this (the second) gate. */
  pair: { dt: number; vAvg: number } | null;
}
const GATE = new WeakMap<Thing, GateRuntime>();
/** Jumps longer than this in one step are teleports (grab, reset), not crossings. */
const TELEPORT_PX = 60;

export function gateRuntime(t: Thing): GateRuntime {
  let r = GATE.get(t);
  if (!r) GATE.set(t, (r = { prev: new Map(), readings: [], pair: null }));
  return r;
}

const gate = makeMeasureDef('gate', ['a', 'b'], {
  label: 'Speed gate',
  icon: '🚦',
  postStep(t, _dt, ctx) {
    const rt = gateRuntime(t);
    const a = t.data.a as Vec;
    const b = t.data.b as Vec;
    const now = ctx.simTime; // end of the step
    const seen = new Set<number>();
    for (const th of ctx.allThings()) {
      const body = th.bodies[0];
      if (!body || body.isStatic || th.type === 'gate') continue;
      seen.add(body.id);
      const v = velocityNow(body);
      const cur = { x: body.position.x, y: body.position.y, vx: v.x, vy: v.y };
      const p = rt.prev.get(body.id);
      rt.prev.set(body.id, cur);
      if (!p || Math.hypot(cur.x - p.x, cur.y - p.y) > TELEPORT_PX) continue;
      const u = crossing(p, cur, a, b);
      if (u === null) continue;
      const vx = p.vx + (cur.vx - p.vx) * u;
      const vy = p.vy + (cur.vy - p.vy) * u;
      const reading = { thingId: th.id, t: now - (1 - u) * STEP_S, v: (Math.hypot(vx, vy) * 60) / 100 };
      rt.readings = [...rt.readings, reading].slice(-MAX_READINGS);
      // Two gates: the previous gate (in creation order) crossed by the same thing earlier.
      const gates = ctx.allThings().filter((g) => g.type === 'gate');
      const prevGate = gates[gates.indexOf(t) - 1];
      const last = prevGate
        ? [...gateRuntime(prevGate).readings].reverse().find((r) => r.thingId === th.id)
        : undefined;
      if (prevGate && last) rt.pair = twoGate(MEASURE_POS(prevGate), MEASURE_POS(t), last.t, reading.t);
    }
    for (const id of [...rt.prev.keys()]) if (!seen.has(id)) rt.prev.delete(id);
  },
  draw(g, t, rc) {
    const a = t.data.a as Vec;
    const b = t.data.b as Vec;
    const rt = gateRuntime(t);
    const c = rc.theme.accent;
    g.save();
    g.strokeStyle = c;
    g.fillStyle = c;
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.setLineDash([10, 6]);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    g.setLineDash([]);
    for (const e of [a, b]) {
      g.beginPath();
      g.arc(e.x, e.y, 6, 0, Math.PI * 2);
      g.fill();
    }
    const lines = gateLines(rt);
    const x = Math.max(a.x, b.x) + 14;
    let y = Math.min(a.y, b.y) + 4;
    g.font = font(rc, 700);
    g.textAlign = 'left';
    g.textBaseline = 'top';
    for (const l of lines) {
      const w = g.measureText(l).width + 10;
      g.fillStyle = rc.theme.panel;
      g.fillRect(x - 5, y - 3, w, rc.bigText ? 22 : 18);
      g.fillStyle = c;
      g.fillText(l, x, y);
      y += rc.bigText ? 24 : 20;
    }
    g.restore();
  },
  readout: (t) => {
    const l = gateLines(gateRuntime(t));
    return l.length ? l : ['No crossings yet'];
  },
});

function gateLines(rt: GateRuntime): string[] {
  const out = [...rt.readings].reverse().map((r) => `v = ${r.v.toFixed(2)} m/s @ ${r.t.toFixed(2)} s`);
  if (rt.pair) out.push(`Δt = ${rt.pair.dt.toFixed(3)} s · v̄ = ${rt.pair.vAvg.toFixed(2)} m/s`);
  return out;
}

register(ruler);
register(protractor);
register(gate);

export const MEASURE_TYPES = ['ruler', 'protractor', 'gate'];
