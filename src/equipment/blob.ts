import Matter from 'matter-js';
import decomp from 'poly-decomp';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { massStr } from '../core/format';
import { PX2_PER_M2, centroid, checkPolygon, polygonArea } from '../drawing/polygon';
import {
  applyBase,
  applySurfaceProps,
  baseSerialize,
  bool,
  mainBody,
  makeThing,
  num,
  setFrozen,
  setMassKg,
} from './base';
import { material, MATERIALS, MATERIAL_NAMES, isMaterial, type MaterialName } from './materials';
import { register } from './registry';

const { Bodies, Body, Common } = Matter;
Common.setDecomp(decomp);

/** Areal density of drawn shapes (kg/m², spec 03 §6). */
export const AREAL_DENSITY = 5;

interface BlobData extends Record<string, unknown> {
  /** Outline relative to the body position at angle 0 (stage px). */
  verts: Vec[];
  material: MaterialName;
  /** kg/m². */
  density: number;
  mass: number;
}

const dataOf = (t: Thing): BlobData => t.data as BlobData;

/** Build the physics body for an outline (absolute stage px). Null when Matter can't decompose it. */
function buildBody(abs: readonly Vec[]): { body: Matter.Body; rel: Vec[] } | null {
  const c = centroid(abs);
  const verts = abs.map((p) => ({ x: p.x, y: p.y }));
  const body = Bodies.fromVertices(c.x, c.y, [verts], {}, true, 0.01, 1);
  if (!body || !body.vertices?.length || !Number.isFinite(body.position.x)) return null;
  // fromVertices re-centres on its own centre of mass: align our outline to the body's bounds so the
  // drawing matches the physics exactly.
  const bb = body.bounds;
  const minX = Math.min(...abs.map((p) => p.x));
  const minY = Math.min(...abs.map((p) => p.y));
  const dx = bb.min.x - minX;
  const dy = bb.min.y - minY;
  const rel = abs.map((p) => ({
    x: round2(p.x + dx - body.position.x),
    y: round2(p.y + dy - body.position.y),
  }));
  return { body, rel };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function configure(t: Thing): void {
  const d = dataOf(t);
  const b = mainBody(t)!;
  const m = material(d.material);
  setMassKg(b, d.mass);
  applySurfaceProps(b, m.restitution, m.mu);
}

/** Outline in stage coordinates. */
export function blobOutline(t: Thing): Vec[] {
  const b = mainBody(t)!;
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return dataOf(t).verts.map((p) => ({
    x: b.position.x + p.x * c - p.y * s,
    y: b.position.y + p.x * s + p.y * c,
  }));
}

/** Validate an outline and say why it can't become an object. */
export function blobProblem(outline: readonly Vec[]): string | null {
  const c = checkPolygon(outline);
  if (!c.ok) return c.reason;
  return buildBody(outline) ? null : 'Try a simpler shape';
}

function pointInPoly(p: Vec, poly: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const def: EquipmentDef = {
  type: 'blob',
  label: 'Drawn shape',
  icon: '🔷',
  category: 'draw',
  menu: false,
  synonyms: ['drawn shape', 'drawn object', 'custom shape'],
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const raw = Array.isArray(params.outline)
      ? (params.outline as Vec[])
      : [
          { x: at.x - 50, y: at.y - 40 },
          { x: at.x + 50, y: at.y - 40 },
          { x: at.x + 30, y: at.y + 40 },
          { x: at.x - 40, y: at.y + 30 },
        ];
    const problem = checkPolygon(raw);
    if (!problem.ok) throw new Error(problem.reason);
    const built = buildBody(raw);
    if (!built) throw new Error('Try a simpler shape');
    const mat = isMaterial(params.material) ? params.material : 'plastic';
    const density = clamp(num(params.density, AREAL_DENSITY), 0.1, 200);
    const d: BlobData = {
      verts: built.rel,
      material: mat,
      density,
      mass: round2(Math.max(0.05, (polygonArea(raw) / PX2_PER_M2) * density)),
    };
    if (typeof params.mass === 'number') d.mass = clamp(params.mass, 0.05, 1000);
    const t = makeThing(ctx, 'blob', 'Shape', d);
    t.bodies.push(built.body);
    configure(t);
    const hover = bool(params.hover, false);
    if (bool(params.frozen, false) || hover) {
      setFrozen(t, true, ctx.world);
      t.hover = hover;
    }
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    const verts = s.data.verts as Vec[];
    const outline = verts.map((p) => ({ x: p.x + s.x, y: p.y + s.y }));
    const t = def.create(ctx, { x: s.x, y: s.y }, { ...s.data, outline });
    dataOf(t).verts = verts.map((p) => ({ ...p }));
    dataOf(t).mass = num(s.data.mass, dataOf(t).mass);
    configure(t);
    return applyBase(t, s, ctx.world);
  },
  draw(g, t, rc) {
    const pts = blobOutline(t);
    const m = material(dataOf(t).material);
    g.save();
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.fillStyle = m.color;
    g.globalAlpha = 0.9;
    g.fill();
    g.globalAlpha = 1;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,.4)';
    g.lineWidth = 2;
    g.stroke();
    if (t.hover) {
      const a = rc.reducedMotion ? 0.55 : 0.35 + 0.3 * Math.sin(rc.now / 250);
      g.strokeStyle = `rgba(124,240,197,${a})`;
      g.lineWidth = 4;
      g.stroke();
    } else if (t.frozen) {
      g.setLineDash([6, 5]);
      g.strokeStyle = 'rgba(200,225,255,.85)';
      g.stroke();
      g.setLineDash([]);
    }
    const b = mainBody(t)!;
    g.font = `700 ${Math.round(13 * (rc.bigText ? 1.35 : 1))}px system-ui, sans-serif`;
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(massStr(dataOf(t).mass), b.position.x, b.position.y);
    g.restore();
  },
  hitTest(t, p): Hit | null {
    const o = blobOutline(t);
    if (pointInPoly(p, o)) return { thing: t, body: mainBody(t), point: p };
    // Forgiving edge reach.
    const near = o.some((q, i) => {
      const r = o[(i + 1) % o.length];
      return distToSeg(p, q, r) < 16;
    });
    return near ? { thing: t, body: mainBody(t), point: p } : null;
  },
  props: [
    { key: 'mass', label: 'Mass', unit: 'kg', kind: 'number', min: 0.05, max: 1000, step: 0.5 },
    { key: 'density', label: 'Areal density', unit: 'kg/m²', kind: 'number', min: 0.1, max: 200, step: 1 },
    {
      key: 'material',
      label: 'Material',
      kind: 'select',
      options: MATERIAL_NAMES.map((m) => ({ value: m, label: MATERIALS[m].label })),
    },
  ],
  getProp(t, key) {
    return dataOf(t)[key];
  },
  setProp(t, key, value) {
    const d = dataOf(t);
    if (key === 'mass') d.mass = clamp(Number(value), 0.05, 1000);
    else if (key === 'density') {
      d.density = clamp(Number(value), 0.1, 200);
      d.mass = round2(Math.max(0.05, (polygonArea(d.verts) / PX2_PER_M2) * d.density));
    } else if (key === 'material' && isMaterial(value)) d.material = value;
    configure(t);
  },
  readout(t, rc) {
    const d = dataOf(t);
    const b = mainBody(t)!;
    const v = (Math.hypot(b.velocity.x, b.velocity.y) * 60) / 100;
    return [
      `m = ${massStr(d.mass)}  ·  A = ${rc.fmt(polygonArea(d.verts) / PX2_PER_M2, 'm²')}`,
      `v = ${rc.fmt(v, 'm/s')}`,
    ];
  },
  moveTo(t, p) {
    Body.setPosition(mainBody(t)!, p);
  },
};

function distToSeg(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
}

register(def);
