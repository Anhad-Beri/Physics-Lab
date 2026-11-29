import type { EquipCtx, EquipmentDef, Hit, RenderCtx, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import {
  imageDistance,
  magnification,
  nmColour,
  traceRay,
  WHITE,
  type Ray,
  type RaySegment,
} from '../optics/trace';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { axisOf, od, opticalElements, type OpticsData } from './opticsParts';
import { register } from './registry';

/** Light sources (ray box, point source) and the object arrow (spec 01 §5.7, §7). */
export const COLOURS: { value: string; label: string; nm: number }[] = [
  { value: 'white', label: 'White', nm: WHITE },
  { value: 'red', label: 'Red', nm: 650 },
  { value: 'yellow', label: 'Yellow', nm: 575 },
  { value: 'green', label: 'Green', nm: 530 },
  { value: 'blue', label: 'Blue', nm: 470 },
  { value: 'violet', label: 'Violet', nm: 410 },
];
const nmOf = (c: unknown) => COLOURS.find((x) => x.value === c)?.nm ?? 650;
const RAY_GAP = 16;

/** Rays emitted by a source thing. */
export function sourceRays(t: Thing): Ray[] {
  const d = od(t);
  const nm = nmOf(d.colour);
  const n = Number(d.count);
  if (t.type === 'rayBox') {
    const ax = axisOf(t);
    const v = { x: -ax.y, y: ax.x };
    return Array.from({ length: n }, (_, i) => {
      const off = (i - (n - 1) / 2) * RAY_GAP;
      return { o: { x: d.at.x + ax.x * 26 + v.x * off, y: d.at.y + ax.y * 26 + v.y * off }, d: ax, nm, I: 1 };
    });
  }
  return Array.from({ length: n }, (_, i) => {
    const a = d.angle + (i / n) * Math.PI * 2;
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    return { o: { x: d.at.x + dir.x * 10, y: d.at.y + dir.y * 10 }, d: dir, nm, I: 1 };
  });
}

/** Trace every ray of a source through the scene's optical elements. */
export function traceSource(t: Thing, scene: readonly Thing[]): RaySegment[] {
  const els = opticalElements(scene);
  const out: RaySegment[] = [];
  for (const r of sourceRays(t)) traceRay(r, els, out);
  return out;
}

function drawRays(c: CanvasRenderingContext2D, segs: readonly RaySegment[]): void {
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineWidth = 2;
  c.lineCap = 'round';
  for (const s of segs) {
    c.strokeStyle = nmColour(s.nm, Math.min(1, 0.85 * s.I));
    c.beginPath();
    c.moveTo(s.a.x, s.a.y);
    c.lineTo(s.b.x, s.b.y);
    c.stroke();
  }
  c.restore();
}

/**
 * The lens or curved mirror an object arrow belongs to: the nearest one whose axis passes within
 * 150 px of the object (and, for a mirror, with the object on its reflecting side).
 */
export function opticFor(obj: Thing, scene: readonly Thing[]): Thing | null {
  let best: Thing | null = null;
  let bestD = Infinity;
  const o = od(obj).at;
  for (const t of scene) {
    if (t.hidden || (t.type !== 'lens' && t.type !== 'curvedMirror')) continue;
    const ax = axisOf(t);
    const rel = { x: o.x - od(t).at.x, y: o.y - od(t).at.y };
    const along = rel.x * ax.x + rel.y * ax.y;
    const off = Math.abs(rel.x * -ax.y + rel.y * ax.x);
    if (off > 150) continue;
    if (t.type === 'curvedMirror' && along <= 0) continue;
    if (Math.abs(along) < bestD) {
      bestD = Math.abs(along);
      best = t;
    }
  }
  return best;
}

export interface ImageInfo {
  f: number;
  dO: number;
  dI: number;
  m: number;
  real: boolean;
  base: Vec;
  tip: Vec;
}

/** Image formation (1/f = 1/d_o + 1/d_i, m = −d_i/d_o) for an object arrow, in metres; positions in px. */
export function imageOf(obj: Thing, optic: Thing): ImageInfo | null {
  const ax = axisOf(optic);
  const v = { x: -ax.y, y: ax.x };
  const c = od(optic).at;
  const o = od(obj).at;
  const rel = { x: o.x - c.x, y: o.y - c.y };
  const along = rel.x * ax.x + rel.y * ax.y;
  const side = Math.sign(along) || -1;
  const dO = Math.abs(along) / PX_PER_M;
  if (dO < 1e-3) return null;
  const f = Number(od(optic).f);
  const dI = imageDistance(f, dO);
  if (!Number.isFinite(dI)) return { f, dO, dI, m: Infinity, real: true, base: c, tip: c };
  const m = magnification(dO, dI);
  const hb = rel.x * v.x + rel.y * v.y;
  const H = Number(od(obj).h);
  const up = upOf(obj);
  const hTip = hb + H * (up.x * v.x + up.y * v.y);
  // Lens: a real image forms on the far side; mirror: on the same side.
  const sgn = optic.type === 'lens' ? -side : side;
  const at = (h: number): Vec => ({
    x: c.x + ax.x * sgn * dI * PX_PER_M + v.x * h * m,
    y: c.y + ax.y * sgn * dI * PX_PER_M + v.y * h * m,
  });
  return { f, dO, dI, m, real: dI > 0, base: at(hb), tip: at(hTip) };
}

/** "Up" for an object arrow: perpendicular to its angle, pointing up the screen. */
function upOf(t: Thing): Vec {
  const a = od(t).angle;
  const u = { x: Math.sin(a), y: -Math.cos(a) };
  return u.y > 0 ? { x: -u.x, y: -u.y } : u;
}

function arrow(c: CanvasRenderingContext2D, a: Vec, b: Vec, colour: string, dashed: boolean): void {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 2) return;
  const ux = (b.x - a.x) / L;
  const uy = (b.y - a.y) / L;
  c.strokeStyle = colour;
  c.fillStyle = colour;
  c.lineWidth = 4;
  c.setLineDash(dashed ? [7, 6] : []);
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x - ux * 10, b.y - uy * 10);
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  c.moveTo(b.x, b.y);
  c.lineTo(b.x - ux * 16 - uy * 9, b.y - uy * 16 + ux * 9);
  c.lineTo(b.x - ux * 16 + uy * 9, b.y - uy * 16 - ux * 9);
  c.closePath();
  c.fill();
}

interface Spec {
  type: string;
  label: string;
  icon: string;
  synonyms: string[];
  hint: string;
  defaults: Record<string, unknown>;
}

function makeDef(s: Spec, extra: Partial<EquipmentDef>): EquipmentDef {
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
      for (const [k, v] of Object.entries(s.defaults)) d[k] = params[k] ?? v;
      if (typeof d.count === 'number') d.count = clamp(Math.round(d.count), 1, 48);
      return makeThing(ctx, s.type, s.label, d);
    },
    serialize: (t) => baseSerialize(t, { ...od(t) }),
    deserialize(ctx: EquipCtx, ser: SerializedThing) {
      return applyBase(def.create(ctx, { x: ser.x, y: ser.y }, ser.data), ser);
    },
    hitTest: (t, p): Hit | null =>
      Math.hypot(p.x - od(t).at.x, p.y - od(t).at.y) < 30 ? { thing: t, point: p, part: 'body' } : null,
    moveTo(t, p) {
      od(t).at = { x: clamp(p.x, 20, STAGE_W - 20), y: clamp(p.y, 20, GROUND_Y - 20) };
    },
    draw: () => undefined,
    props: [],
    getProp(t, key) {
      if (key === 'angle') return Math.round((od(t).angle * 180) / Math.PI);
      return od(t)[key];
    },
    setProp(t, key, value) {
      const d = od(t);
      if (key === 'angle') d.angle = (Number(value) * Math.PI) / 180;
      else if (key === 'count') d.count = clamp(Math.round(Number(value)), 1, t.type === 'rayBox' ? 7 : 48);
      else if (key === 'h') d.h = clamp(Number(value), 20, 300);
      else if (key in s.defaults) d[key] = value;
    },
    position: (t) => ({ ...od(t).at }),
    radius: () => 30,
    twoHand(t, g) {
      od(t).angle = Number(g.start.props.angle) + (g.rotation * Math.PI) / 180;
      return `${Math.round((od(t).angle * 180) / Math.PI)}°`;
    },
    ...extra,
  };
  return def;
}

const angleProp = {
  key: 'angle',
  label: 'Direction',
  kind: 'number',
  min: -180,
  max: 180,
  step: 5,
  unit: '°',
} as const;
const colourProp = {
  key: 'colour',
  label: 'Colour',
  kind: 'select',
  options: COLOURS.map(({ value, label }) => ({ value, label })),
} as const;

register(
  makeDef(
    {
      type: 'rayBox',
      label: 'Ray box',
      icon: '🔦',
      synonyms: ['ray box', 'light box', 'laser', 'light ray', 'torch', 'beam'],
      hint: 'Shine 1–7 parallel rays at mirrors, lenses and prisms.',
      defaults: { count: 3, colour: 'white' },
    },
    {
      props: [
        angleProp,
        { key: 'count', label: 'Rays', kind: 'number', min: 1, max: 7, step: 1 },
        colourProp,
      ],
      draw(c, t, rc) {
        drawRays(c, traceSource(t, rc.things ?? [t]));
        const d = od(t);
        c.save();
        c.translate(d.at.x, d.at.y);
        c.rotate(d.angle);
        c.fillStyle = '#2b3340';
        c.strokeStyle = '#9aa4b2';
        c.lineWidth = 2;
        c.fillRect(
          -30,
          -Math.max(16, (Number(d.count) * RAY_GAP) / 2 + 6),
          56,
          Math.max(32, Number(d.count) * RAY_GAP + 12),
        );
        c.strokeRect(
          -30,
          -Math.max(16, (Number(d.count) * RAY_GAP) / 2 + 6),
          56,
          Math.max(32, Number(d.count) * RAY_GAP + 12),
        );
        c.restore();
      },
    },
  ),
);

register(
  makeDef(
    {
      type: 'pointSource',
      label: 'Point light',
      icon: '💡',
      synonyms: ['point source', 'light bulb', 'lamp', 'light source', 'candle'],
      hint: 'A fan of rays in every direction.',
      defaults: { count: 16, colour: 'yellow' },
    },
    {
      props: [{ key: 'count', label: 'Rays', kind: 'number', min: 4, max: 48, step: 2 }, colourProp],
      draw(c, t, rc) {
        drawRays(c, traceSource(t, rc.things ?? [t]));
        const d = od(t);
        c.fillStyle = nmColour(nmOf(d.colour));
        c.beginPath();
        c.arc(d.at.x, d.at.y, 10, 0, Math.PI * 2);
        c.fill();
      },
    },
  ),
);

/** Lazy readout/draw scene for the object arrow (readout has no scene; draw caches it). */
const SCENE = new WeakMap<Thing, readonly Thing[]>();

function objectLines(t: Thing, rc: RenderCtx): string[] {
  const scene = rc.things ?? SCENE.get(t) ?? [t];
  const optic = opticFor(t, scene);
  if (!optic) return ['Add a lens or curved mirror to form an image'];
  const im = imageOf(t, optic);
  if (!im) return ['Move the object off the lens'];
  if (!Number.isFinite(im.dI)) return [`d_o = f = ${rc.fmt(im.f, 'm')}: image at infinity`];
  return [
    `f = ${rc.fmt(im.f, 'm')}  ·  d_o = ${rc.fmt(im.dO, 'm')}  ·  d_i = ${rc.fmt(im.dI, 'm')}`,
    `1/f = 1/d_o + 1/d_i  ·  m = −d_i/d_o = ${rc.fmt(im.m)}`,
    `${im.real ? 'real' : 'virtual'}, ${im.m < 0 ? 'inverted' : 'upright'}, ${Math.abs(im.m) > 1 ? 'magnified' : 'diminished'}`,
  ];
}

register(
  makeDef(
    {
      type: 'objectArrow',
      label: 'Object arrow',
      icon: '⬆️',
      synonyms: ['object', 'arrow object', 'candle object', 'image formation'],
      hint: 'Put it on a lens axis: the image (dashed if virtual) follows 1/f = 1/d_o + 1/d_i.',
      defaults: { h: 80 },
    },
    {
      props: [{ key: 'h', label: 'Height', kind: 'number', min: 20, max: 300, step: 5, unit: 'px' }],
      hitTest(t, p) {
        const d = od(t);
        const up = upOf(t);
        const tip = { x: d.at.x + up.x * Number(d.h), y: d.at.y + up.y * Number(d.h) };
        const mid = { x: (d.at.x + tip.x) / 2, y: (d.at.y + tip.y) / 2 };
        return Math.hypot(p.x - mid.x, p.y - mid.y) < Number(d.h) / 2 + 14
          ? { thing: t, point: p, part: 'body' }
          : null;
      },
      draw(c, t, rc) {
        const scene = rc.things ?? [t];
        SCENE.set(t, scene);
        const d = od(t);
        const up = upOf(t);
        const tip = { x: d.at.x + up.x * Number(d.h), y: d.at.y + up.y * Number(d.h) };
        c.save();
        arrow(c, d.at, tip, '#ff8a6a', false);
        const optic = opticFor(t, scene);
        const im = optic && imageOf(t, optic);
        if (im && Number.isFinite(im.dI) && Math.abs(im.m) < 20) {
          arrow(c, im.base, im.tip, im.real ? '#ffb199' : 'rgba(255,177,153,.75)', !im.real);
          c.font = '600 12px system-ui, sans-serif';
          c.fillStyle = rc.theme.textDim;
          c.textAlign = 'center';
          c.fillText(im.real ? 'image' : 'virtual image', im.base.x, im.base.y + (im.m < 0 ? -10 : 18));
        }
        c.restore();
      },
      readout: objectLines,
    },
  ),
);
