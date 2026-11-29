import Matter from 'matter-js';
import type {
  EquipCtx,
  EquipmentDef,
  Hit,
  PropDef,
  SerializedThing,
  Thing,
  TwoHandGesture,
  Vec,
} from '../core/types';
import { clamp } from '../core/math';
import { plugin } from '../physics/world';
import { applyBase, baseSerialize, bool, mainBody, makeThing, num, setMassKg, str } from './base';
import { register } from './registry';

const { Bodies, Body } = Matter;

/** Track mass when made dynamic (kg per metre of track). */
const KG_PER_M = 2;
const MAX_POINTS = 240;

interface TrackData extends Record<string, unknown> {
  /** Polyline relative to the body position, at angle 0 (stage px). */
  pts: Vec[];
  thick: number;
  mu: number;
  colour: string;
  dynamic: boolean;
}

const dataOf = (t: Thing): TrackData => t.data as TrackData;

export function trackLength(pts: readonly Vec[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

/** Drop near-duplicate points and cap the count (long scribbles). */
function cleanPoints(raw: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (const p of raw) {
    const l = out[out.length - 1];
    if (!l || Math.hypot(p.x - l.x, p.y - l.y) >= 2) out.push({ x: p.x, y: p.y });
  }
  if (out.length <= MAX_POINTS) return out;
  const step = (out.length - 1) / (MAX_POINTS - 1);
  return Array.from({ length: MAX_POINTS }, (_, i) => out[Math.round(i * step)]);
}

/**
 * Compound body: thin rectangles between consecutive points plus circles at the joints so balls don't
 * snag (spec 03 §5). Built at angle 0 around `origin` + relative points.
 */
function buildBody(abs: readonly Vec[], d: TrackData): Matter.Body {
  const parts: Matter.Body[] = [];
  const r = d.thick / 2;
  for (let i = 1; i < abs.length; i++) {
    const a = abs[i - 1];
    const b = abs[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.5) continue;
    const seg = Bodies.rectangle((a.x + b.x) / 2, (a.y + b.y) / 2, len, d.thick, {
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    });
    parts.push(seg);
    if (i < abs.length - 1) parts.push(Bodies.circle(b.x, b.y, r, {}, 16));
  }
  const body = parts.length === 1 ? parts[0] : Body.create({ parts });
  surfaceProps(body, d);
  return body;
}

function surfaceProps(body: Matter.Body, d: TrackData): void {
  if (d.dynamic) {
    Body.setStatic(body, false);
    setMassKg(body, Math.max(0.2, (trackLength(d.pts) / 100) * KG_PER_M));
    for (const p of body.parts) {
      p.friction = Math.min(d.mu, 0.8);
      p.frictionStatic = 0.5;
      p.restitution = 0.1;
    }
  } else {
    Body.setStatic(body, true);
    // setStatic forces friction 1 / restitution 0: tracks use the custom Coulomb model (Matter friction 0).
    for (const p of body.parts) {
      p.friction = 0;
      p.frictionStatic = 0;
      p.restitution = 0;
    }
  }
  plugin(body).mu = d.mu;
  plugin(body).ownFriction = d.mu;
  plugin(body).ownRestitution = d.dynamic ? 0.1 : 0;
}

/** Replace the thing's body, keeping its pose (props changed). */
function rebuild(t: Thing, ctx: EquipCtx | null): void {
  const old = mainBody(t)!;
  const d = dataOf(t);
  const pos = { ...old.position };
  const angle = old.angle;
  const b = buildBody(
    d.pts.map((p) => ({ x: p.x + pos.x, y: p.y + pos.y })),
    d,
  );
  // Compound centroid of the same geometry is the same point; pin it exactly.
  Body.setPosition(b, pos);
  Body.setAngle(b, angle);
  if (ctx) ctx.world.removeBody(old);
  t.bodies[0] = b;
  if (ctx) ctx.world.addBody(b, t);
}

/** Two-hand: rotate + scale the polyline about its centroid (spec 02 §5). */
function trackTwoHand(t: Thing, g: TwoHandGesture, ctx: EquipCtx): string {
  const d = dataOf(t);
  const p0 = g.start.props.pts as Vec[];
  const r = (g.rotation * Math.PI) / 180;
  const c = Math.cos(r) * g.scale;
  const s = Math.sin(r) * g.scale;
  d.pts = p0.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  Body.setPosition(mainBody(t)!, { x: g.start.pos.x + g.shift.x, y: g.start.pos.y + g.shift.y });
  rebuild(t, ctx);
  return `×${g.scale.toFixed(1)} · ${Math.round(g.rotation)}°`;
}

/** Track polyline in stage coordinates (follows rotation when dynamic). */
export function trackPoints(t: Thing): Vec[] {
  const b = mainBody(t)!;
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return dataOf(t).pts.map((p) => ({
    x: b.position.x + p.x * c - p.y * s,
    y: b.position.y + p.x * s + p.y * c,
  }));
}

function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}

export interface TrackKind {
  type: string;
  label: string;
  icon: string;
  synonyms: string[];
  colour: string;
  /** Extra props (container: Fill with…). Return true from setProp when handled. */
  extraProps?: PropDef[];
  setExtra?(t: Thing, key: string, value: unknown, ctx: EquipCtx): boolean;
}

/** Track-like polyline equipment (track, container). */
export function makeTrackDef(k: TrackKind): EquipmentDef {
  const def: EquipmentDef = {
    type: k.type,
    label: k.label,
    icon: k.icon,
    category: 'draw',
    menu: false,
    synonyms: k.synonyms,
    layer: 'static',
    create(ctx, at, params = {}) {
      const raw = Array.isArray(params.points) ? (params.points as Vec[]) : null;
      const abs = cleanPoints(
        raw ?? [
          { x: at.x - 200, y: at.y - 100 },
          { x: at.x, y: at.y },
          { x: at.x + 200, y: at.y - 100 },
        ],
      );
      if (abs.length < 2) throw new Error('track needs at least 2 points');
      const d: TrackData = {
        pts: [],
        thick: clamp(num(params.thick, 10), 4, 40),
        mu: clamp(num(params.mu, 0.1), 0, 1),
        colour: str(params.colour, k.colour),
        dynamic: bool(params.dynamic, false),
      };
      const t = makeThing(ctx, k.type, k.label, d);
      const b = buildBody(abs, d);
      const r2 = (v: number) => Math.round(v * 100) / 100;
      d.pts = abs.map((p) => ({ x: r2(p.x - b.position.x), y: r2(p.y - b.position.y) }));
      t.bodies[0] = b;
      return t;
    },
    serialize: (t) => baseSerialize(t),
    deserialize(ctx: EquipCtx, s: SerializedThing) {
      const pts = (s.data.pts as Vec[]).map((p) => ({ x: p.x + s.x, y: p.y + s.y }));
      const t = def.create(ctx, { x: s.x, y: s.y }, { ...s.data, points: pts });
      // Keep the saved relative polyline exactly (x/y are rounded on save; re-deriving would drift).
      dataOf(t).pts = (s.data.pts as Vec[]).map((p) => ({ x: p.x, y: p.y }));
      return applyBase(t, s);
    },
    draw(g, t) {
      const d = dataOf(t);
      const pts = trackPoints(t);
      g.save();
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(0,0,0,.35)';
      g.lineWidth = d.thick + 3;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
      g.strokeStyle = d.colour;
      g.lineWidth = d.thick;
      g.stroke();
      g.restore();
    },
    hitTest(t, p): Hit | null {
      const pts = trackPoints(t);
      const reach = dataOf(t).thick / 2 + 10;
      for (let i = 1; i < pts.length; i++)
        if (segDist(p, pts[i - 1], pts[i]) <= reach) return { thing: t, body: mainBody(t), point: p };
      return null;
    },
    props: [
      { key: 'mu', label: 'Friction μ', kind: 'number', min: 0, max: 1, step: 0.05 },
      { key: 'thick', label: 'Thickness', unit: 'px', kind: 'number', min: 4, max: 40, step: 2 },
      { key: 'colour', label: 'Colour', kind: 'color' },
      { key: 'dynamic', label: 'Make dynamic', kind: 'toggle' },
      ...(k.extraProps ?? []),
    ],
    getProp(t, key) {
      return dataOf(t)[key];
    },
    twoHand: trackTwoHand,
    setProp(t, key, value, ctx) {
      if (k.setExtra?.(t, key, value, ctx)) return;
      const d = dataOf(t);
      if (key === 'mu') d.mu = clamp(Number(value), 0, 1);
      else if (key === 'thick') d.thick = clamp(Number(value), 4, 40);
      else if (key === 'colour') d.colour = String(value);
      else if (key === 'dynamic') d.dynamic = Boolean(value);
      if (key !== 'colour') rebuild(t, ctx);
    },
    readout(t, rc) {
      const d = dataOf(t);
      return [
        `${k.label.toLowerCase()} · ${rc.fmt(trackLength(d.pts) / 100, 'm')}`,
        `μ = ${d.mu.toFixed(2)}`,
      ];
    },
    moveTo(t, p) {
      Body.setPosition(mainBody(t)!, p);
    },
  };
  return def;
}

register(
  makeTrackDef({
    type: 'track',
    label: 'Track',
    icon: '〰️',
    synonyms: ['drawn track', 'curve', 'half pipe', 'halfpipe', 'u track', 'solid line'],
    colour: '#e8eeff',
  }),
);
