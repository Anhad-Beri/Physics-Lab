import type {
  EquipCtx,
  EquipmentDef,
  Hit,
  PropDef,
  RenderCtx,
  SerializedThing,
  Thing,
  Vec,
} from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import { inPolygon, type OpticalElement } from '../optics/trace';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

/**
 * Optical parts (spec 01 §5.7, §7): flat mirror (or a mirror-pen polyline), curved mirror, thin lens,
 * glass block, prism. Each is a non-physical static thing with a position and an angle; the ray
 * tracer sees them through `opticalElements()`.
 */
export interface OpticsData extends Record<string, unknown> {
  at: Vec;
  angle: number;
}

export const od = (t: Thing): OpticsData => t.data as OpticsData;
const rot = (p: Vec, a: number): Vec => ({
  x: p.x * Math.cos(a) - p.y * Math.sin(a),
  y: p.x * Math.sin(a) + p.y * Math.cos(a),
});
export const toWorld = (t: Thing, p: Vec): Vec => {
  const d = od(t);
  const r = rot(p, d.angle);
  return { x: d.at.x + r.x, y: d.at.y + r.y };
};
export const axisOf = (t: Thing): Vec => ({ x: Math.cos(od(t).angle), y: Math.sin(od(t).angle) });

const APERTURE = 180;
const LENS_HALF = 100;

/** Curved-mirror geometry: centre of curvature, radius, arc mid-angle and half-span. */
export function arcOf(t: Thing): { c: Vec; R: number; mid: number; half: number } {
  const d = od(t);
  const f = Number(d.f) * PX_PER_M;
  const R = Math.abs(2 * f);
  const ax = axisOf(t);
  const concave = f > 0;
  const c = concave
    ? { x: d.at.x + ax.x * R, y: d.at.y + ax.y * R }
    : { x: d.at.x - ax.x * R, y: d.at.y - ax.y * R };
  const mid = concave ? d.angle + Math.PI : d.angle;
  return { c, R, mid, half: Math.asin(Math.min(0.95, APERTURE / 2 / R)) };
}

function polyOf(t: Thing): Vec[] {
  const d = od(t);
  if (t.type === 'glassBlock') {
    const w = Number(d.w) / 2;
    const h = Number(d.h) / 2;
    return [
      { x: -w, y: -h },
      { x: w, y: -h },
      { x: w, y: h },
      { x: -w, y: h },
    ].map((p) => toWorld(t, p));
  }
  const s = Number(d.side);
  const r = s / Math.sqrt(3);
  return [0, 1, 2].map((k) => toWorld(t, rot({ x: 0, y: -r }, (k * 2 * Math.PI) / 3)));
}

function mirrorPoints(t: Thing): Vec[] {
  const pts = (od(t).points as Vec[] | undefined) ?? [
    { x: -80, y: 0 },
    { x: 80, y: 0 },
  ];
  return pts.map((p) => toWorld(t, p));
}

/** Every optical element in a scene. */
export function opticalElements(things: readonly Thing[]): OpticalElement[] {
  const out: OpticalElement[] = [];
  for (const t of things) {
    if (t.hidden) continue;
    switch (t.type) {
      case 'mirror': {
        const p = mirrorPoints(t);
        for (let i = 1; i < p.length; i++) out.push({ kind: 'mirror', a: p[i - 1], b: p[i] });
        break;
      }
      case 'curvedMirror':
        out.push({ kind: 'arcMirror', ...arcOf(t) });
        break;
      case 'lens':
        out.push({
          kind: 'lens',
          c: od(t).at,
          axis: axisOf(t),
          half: LENS_HALF,
          f: Number(od(t).f) * PX_PER_M,
        });
        break;
      case 'glassBlock':
        out.push({ kind: 'glass', pts: polyOf(t), n: Number(od(t).n), dispersive: false });
        break;
      case 'prism':
        out.push({ kind: 'glass', pts: polyOf(t), n: 1.52, dispersive: true });
        break;
    }
  }
  return out;
}

const segDist = (p: Vec, a: Vec, b: Vec) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const u = L2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
};

function hit(t: Thing, p: Vec): boolean {
  switch (t.type) {
    case 'mirror': {
      const q = mirrorPoints(t);
      return q.some((a, i) => i > 0 && segDist(p, q[i - 1], a) < 14);
    }
    case 'curvedMirror': {
      const { c, R, mid, half } = arcOf(t);
      const a = Math.atan2(p.y - c.y, p.x - c.x) - mid;
      return (
        Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - R) < 14 &&
        Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= half + 0.05
      );
    }
    case 'lens': {
      const ax = axisOf(t);
      const v = { x: -ax.y, y: ax.x };
      const c = od(t).at;
      return (
        segDist(
          p,
          { x: c.x - v.x * LENS_HALF, y: c.y - v.y * LENS_HALF },
          { x: c.x + v.x * LENS_HALF, y: c.y + v.y * LENS_HALF },
        ) < 18
      );
    }
    default:
      return (
        inPolygon(p, polyOf(t)) || polyOf(t).some((a, i, q) => segDist(p, a, q[(i + 1) % q.length]) < 10)
      );
  }
}

function drawPart(c: CanvasRenderingContext2D, t: Thing, rc: RenderCtx): void {
  const d = od(t);
  c.save();
  switch (t.type) {
    case 'mirror': {
      const p = mirrorPoints(t);
      c.strokeStyle = '#d9e2ec';
      c.lineWidth = 5;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      p.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
      c.stroke();
      break;
    }
    case 'curvedMirror': {
      const { c: ctr, R, mid, half } = arcOf(t);
      c.strokeStyle = '#d9e2ec';
      c.lineWidth = 5;
      c.beginPath();
      c.arc(ctr.x, ctr.y, R, mid - half, mid + half);
      c.stroke();
      // Focal point marker on the reflecting side.
      const ax = axisOf(t);
      const f = Number(d.f) * PX_PER_M;
      c.fillStyle = rc.theme.accent;
      c.beginPath();
      c.arc(d.at.x + ax.x * f, d.at.y + ax.y * f, 4, 0, Math.PI * 2);
      c.fill();
      c.font = '600 12px system-ui, sans-serif';
      c.fillText('F', d.at.x + ax.x * f + 6, d.at.y + ax.y * f - 6);
      break;
    }
    case 'lens': {
      const ax = axisOf(t);
      const v = { x: -ax.y, y: ax.x };
      const f = Number(d.f) * PX_PER_M;
      // Principal axis (dashed) and both focal points.
      c.strokeStyle = 'rgba(255,255,255,.18)';
      c.setLineDash([6, 6]);
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(d.at.x - ax.x * 700, d.at.y - ax.y * 700);
      c.lineTo(d.at.x + ax.x * 700, d.at.y + ax.y * 700);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = rc.theme.accent;
      for (const s of [-1, 1]) {
        c.beginPath();
        c.arc(d.at.x + ax.x * f * s, d.at.y + ax.y * f * s, 4, 0, Math.PI * 2);
        c.fill();
      }
      // Lens body: a thin lens shape, bulging (converging) or pinched (diverging).
      const bulge = f > 0 ? 14 : -10;
      const top = { x: d.at.x - v.x * LENS_HALF, y: d.at.y - v.y * LENS_HALF };
      const bot = { x: d.at.x + v.x * LENS_HALF, y: d.at.y + v.y * LENS_HALF };
      c.fillStyle = 'rgba(150,200,255,.25)';
      c.strokeStyle = 'rgba(180,220,255,.9)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(top.x - ax.x * 6, top.y - ax.y * 6);
      c.quadraticCurveTo(
        d.at.x + ax.x * bulge * 2,
        d.at.y + ax.y * bulge * 2,
        bot.x - ax.x * 6,
        bot.y - ax.y * 6,
      );
      c.lineTo(bot.x + ax.x * 6, bot.y + ax.y * 6);
      c.quadraticCurveTo(
        d.at.x - ax.x * bulge * 2,
        d.at.y - ax.y * bulge * 2,
        top.x + ax.x * 6,
        top.y + ax.y * 6,
      );
      c.closePath();
      c.fill();
      c.stroke();
      break;
    }
    default: {
      const p = polyOf(t);
      c.fillStyle = t.type === 'prism' ? 'rgba(200,230,255,.22)' : 'rgba(150,200,255,.2)';
      c.strokeStyle = 'rgba(180,220,255,.85)';
      c.lineWidth = 2;
      c.beginPath();
      p.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
      c.closePath();
      c.fill();
      c.stroke();
    }
  }
  c.restore();
}

interface PartSpec {
  type: string;
  label: string;
  icon: string;
  synonyms: string[];
  hint: string;
  defaults: Record<string, number>;
  props: PropDef[];
  limits: Record<string, [number, number]>;
  readout?: (t: Thing, rc: RenderCtx) => string[];
}

function makePart(s: PartSpec): EquipmentDef {
  const def: EquipmentDef = {
    type: s.type,
    label: s.label,
    icon: s.icon,
    category: 'light',
    synonyms: s.synonyms,
    hint: s.hint,
    layer: 'static',
    create(ctx, at, params = {}) {
      const d: OpticsData = {
        at: (params.at as Vec | undefined) ?? {
          x: clamp(at.x, 20, STAGE_W - 20),
          y: clamp(at.y, 20, GROUND_Y - 20),
        },
        angle: num(params.angle, 0),
      };
      for (const [k, v] of Object.entries(s.defaults)) {
        const [lo, hi] = s.limits[k] ?? [-Infinity, Infinity];
        d[k] = clamp(num(params[k], v), lo, hi);
      }
      if (Array.isArray(params.points)) d.points = (params.points as Vec[]).map((p) => ({ x: p.x, y: p.y }));
      return makeThing(ctx, s.type, s.label, d);
    },
    serialize: (t) => baseSerialize(t, { ...od(t) }),
    deserialize(ctx: EquipCtx, ser: SerializedThing) {
      return applyBase(def.create(ctx, { x: ser.x, y: ser.y }, ser.data), ser);
    },
    hitTest: (t, p): Hit | null => (hit(t, p) ? { thing: t, point: p, part: 'body' } : null),
    moveTo(t, p) {
      od(t).at = { x: clamp(p.x, 20, STAGE_W - 20), y: clamp(p.y, 20, GROUND_Y - 20) };
    },
    draw: drawPart,
    props: [
      { key: 'angle', label: 'Angle', kind: 'number', min: -180, max: 180, step: 5, unit: '°' },
      ...s.props,
    ],
    getProp(t, key) {
      if (key === 'angle') return Math.round((od(t).angle * 180) / Math.PI);
      return od(t)[key];
    },
    setProp(t, key, value) {
      if (key === 'angle') od(t).angle = (Number(value) * Math.PI) / 180;
      else if (key in s.defaults) {
        const [lo, hi] = s.limits[key] ?? [-Infinity, Infinity];
        let v = clamp(Number(value), lo, hi);
        // Focal length never 0.
        if (key === 'f' && Math.abs(v) < 0.2) v = v < 0 ? -0.2 : 0.2;
        od(t)[key] = v;
      }
    },
    readout: s.readout,
    position: (t) => ({ ...od(t).at }),
    radius: (t) => (t.type === 'lens' ? LENS_HALF : 100),
    twoHand(t, g) {
      od(t).angle = Number(g.start.props.angle) + (g.rotation * Math.PI) / 180;
      // Lens and curved mirror: spreading the hands changes the focal length.
      if ((t.type === 'lens' || t.type === 'curvedMirror') && typeof g.start.props.f === 'number') {
        const f0 = g.start.props.f;
        od(t).f = clamp(f0 * g.scale, -5, 5);
        return `f = ${(od(t).f as number).toFixed(2)} m`;
      }
      return `${Math.round((od(t).angle * 180) / Math.PI)}°`;
    },
  };
  return def;
}

const fLimits: [number, number] = [-5, 5];
const fProp = (label: string): PropDef => ({
  key: 'f',
  label,
  kind: 'number',
  min: -5,
  max: 5,
  step: 0.1,
  unit: 'm',
});

register(
  makePart({
    type: 'mirror',
    label: 'Flat mirror',
    icon: '🪞',
    synonyms: ['plane mirror', 'mirror', 'reflector'],
    hint: 'Angle of incidence = angle of reflection.',
    defaults: {},
    props: [],
    limits: {},
  }),
);
register(
  makePart({
    type: 'curvedMirror',
    label: 'Curved mirror',
    icon: '🥄',
    synonyms: ['concave mirror', 'convex mirror', 'spherical mirror'],
    hint: 'Concave (f > 0) focuses light at F = R/2; convex (f < 0) spreads it.',
    defaults: { f: 1.5 },
    props: [fProp('Focal length (− = convex)')],
    limits: { f: fLimits },
    readout: (t, rc) => [
      `f = ${rc.fmt(Number(od(t).f), 'm')}  ·  R = 2f = ${rc.fmt(2 * Number(od(t).f), 'm')}`,
    ],
  }),
);
register(
  makePart({
    type: 'lens',
    label: 'Thin lens',
    icon: '🔍',
    synonyms: [
      'lens',
      'converging lens',
      'diverging lens',
      'convex lens',
      'concave lens',
      'magnifying glass',
    ],
    hint: 'Parallel rays meet at F. 1/f = 1/d_o + 1/d_i.',
    defaults: { f: 1.5 },
    props: [fProp('Focal length (− = diverging)')],
    limits: { f: fLimits },
    readout: (t, rc) => [`f = ${rc.fmt(Number(od(t).f), 'm')}  ·  power ${rc.fmt(1 / Number(od(t).f), 'D')}`],
  }),
);
register(
  makePart({
    type: 'glassBlock',
    label: 'Glass block',
    icon: '🧊',
    synonyms: ['glass', 'glass slab', 'rectangular block', 'refraction block', 'perspex block'],
    hint: 'Refraction: n₁ sin θ₁ = n₂ sin θ₂. The ray leaves parallel to how it entered.',
    defaults: { n: 1.5, w: 220, h: 130 },
    props: [{ key: 'n', label: 'Refractive index', kind: 'number', min: 1, max: 2.5, step: 0.05 }],
    limits: { n: [1, 2.5], w: [40, 600], h: [40, 400] },
    readout: (t, rc) => [
      `n = ${rc.fmt(Number(od(t).n))}  ·  critical angle ${rc.fmt((Math.asin(1 / Number(od(t).n)) * 180) / Math.PI, '°')}`,
    ],
  }),
);
register(
  makePart({
    type: 'prism',
    label: 'Prism',
    icon: '🔺',
    synonyms: ['triangular prism', 'dispersion', 'rainbow'],
    hint: 'White light splits: violet bends more than red (n = A + B/λ²).',
    defaults: { side: 170 },
    props: [{ key: 'side', label: 'Size', kind: 'number', min: 60, max: 400, step: 10, unit: 'px' }],
    limits: { side: [60, 400] },
    readout: () => ['n(λ) = 1.5046 + 0.0042/λ²  (λ in µm)', 'n: red 1.514 · violet 1.530'],
  }),
);
