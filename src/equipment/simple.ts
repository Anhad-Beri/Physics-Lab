import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, PropDef, RenderCtx, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, STAGE_W } from '../core/units';
import { massStr } from '../core/format';
import { plugin } from '../physics/world';
import {
  applyBase,
  applySurfaceProps,
  baseSerialize,
  bool,
  circleBody,
  mainBody,
  makeThing,
  num,
  setFrozen,
  setMassKg,
  str,
} from './base';
import { MATERIAL_NAMES, MATERIALS, material } from './materials';
import { motionReadout } from './readouts';
import { register } from './registry';
import { OUTLINE, ballFill, floorShadow, pathBody, shade, tag } from '../render/draw';

const { Bodies, Body } = Matter;

export interface SimpleKind {
  type: string;
  label: string;
  icon: string;
  shape: 'circle' | 'rect';
  r?: number;
  w?: number;
  h?: number;
  mass: number;
  material: keyof typeof MATERIALS;
  color: string;
  emoji?: boolean;
  synonyms: string[];
  menu?: boolean;
  restitution?: number;
}

export const SIMPLE_KINDS: SimpleKind[] = [
  {
    type: 'ball',
    label: 'Ball',
    icon: '⚽',
    shape: 'circle',
    r: 30,
    mass: 1,
    material: 'rubber',
    color: '#5ab0ff',
    synonyms: ['balls', 'sphere', 'marble', 'rubber ball', 'football', 'soccer ball', 'orb'],
  },
  {
    type: 'box',
    label: 'Box',
    icon: '📦',
    shape: 'rect',
    w: 64,
    h: 64,
    mass: 2,
    material: 'wood',
    color: '#ffb347',
    synonyms: ['block', 'crate', 'cube', 'square', 'weight', 'cuboid'],
  },
  {
    type: 'feather',
    label: 'Feather',
    icon: '🪶',
    shape: 'rect',
    w: 80,
    h: 14,
    mass: 0.01,
    material: 'foam',
    color: '#f4f1e8',
    synonyms: ['quill', 'feathers'],
    restitution: 0.1,
  },
  {
    type: 'bowling',
    label: 'Heavy ball',
    icon: '🎳',
    shape: 'circle',
    r: 38,
    mass: 7,
    material: 'steel',
    color: '#3b3f6b',
    synonyms: ['bowling ball', 'heavy ball', 'cannonball', 'cannon ball'],
    restitution: 0.3,
  },
  {
    type: 'apple',
    label: 'Apple',
    icon: '🍎',
    shape: 'circle',
    r: 24,
    mass: 0.2,
    material: 'wood',
    color: '#e8434f',
    emoji: true,
    synonyms: ['apples', 'fruit', 'newtons apple'],
    restitution: 0.4,
  },
  {
    type: 'basketball',
    label: 'Basketball',
    icon: '🏀',
    shape: 'circle',
    r: 36,
    mass: 0.6,
    material: 'rubber',
    color: '#e8833a',
    emoji: true,
    synonyms: ['basket ball'],
  },
  {
    type: 'tennisball',
    label: 'Tennis ball',
    icon: '🎾',
    shape: 'circle',
    r: 18,
    mass: 0.06,
    material: 'rubber',
    color: '#d7f04a',
    emoji: true,
    synonyms: ['tennis ball', 'tennis'],
    restitution: 0.8,
  },
  {
    type: 'rock',
    label: 'Rock',
    icon: '🪨',
    shape: 'circle',
    r: 30,
    mass: 3,
    material: 'steel',
    color: '#8a8f98',
    emoji: true,
    synonyms: ['stone', 'boulder'],
    restitution: 0.1,
  },
  {
    type: 'brick',
    label: 'Brick',
    icon: '🧱',
    shape: 'rect',
    w: 90,
    h: 40,
    mass: 2.5,
    material: 'wood',
    color: '#b5523b',
    emoji: true,
    synonyms: ['bricks'],
    restitution: 0.05,
  },
  {
    type: 'egg',
    label: 'Egg',
    icon: '🥚',
    shape: 'circle',
    r: 20,
    mass: 0.06,
    material: 'plastic',
    color: '#f6ead2',
    emoji: true,
    synonyms: ['eggs', 'raw egg', 'egg drop'],
    restitution: 0.05,
  },
  {
    type: 'balloon',
    label: 'Balloon',
    icon: '🎈',
    shape: 'circle',
    r: 34,
    mass: 0.005,
    material: 'rubber',
    color: '#ff6b9a',
    emoji: true,
    synonyms: ['balloons', 'party balloon', 'air balloon'],
    restitution: 0.6,
  },
  {
    type: 'custom',
    label: 'Custom block',
    icon: '🏷️',
    shape: 'rect',
    w: 80,
    h: 50,
    mass: 1,
    material: 'plastic',
    color: '#9d8cff',
    synonyms: ['custom object', 'custom thing'],
    menu: false,
  },
];

/** Heaviest simple object (kg): enough for a car or a small truck. */
export const MAX_MASS = 20000;
export const MASS_STEPS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 3, 5, 7, 10, 20, 50, 100];
export const SIZE_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

const SIMPLE_PROPS: PropDef[] = [
  { key: 'mass', label: 'Mass', unit: 'kg', kind: 'list', list: MASS_STEPS, min: 0.001, max: MAX_MASS },
  {
    key: 'material',
    label: 'Material',
    kind: 'select',
    options: MATERIAL_NAMES.map((m) => ({ value: m, label: MATERIALS[m].label, swatch: MATERIALS[m].color })),
  },
  { key: 'bounce', label: 'Bounciness', kind: 'number', min: 0, max: 1, step: 0.05 },
  { key: 'size', label: 'Size', unit: '×', kind: 'list', list: SIZE_STEPS, min: 0.5, max: 3 },
  { key: 'color', label: 'Colour', kind: 'color' },
  { key: 'frozen', label: 'Freeze', kind: 'toggle' },
];

interface SimpleData extends Record<string, unknown> {
  mass: number;
  material: string;
  /** Restitution override (null = from material). */
  bounce: number | null;
  /** Friction coefficient override (null = from material). */
  mu?: number | null;
  size: number;
  /** Rect shapes: width / height (drawn rectangles). Default 1. */
  aspect?: number;
  color: string;
  /** The teacher picked a colour: material changes keep it. */
  colorSet?: boolean;
  label?: string;
}

const kindOf = (type: string): SimpleKind => SIMPLE_KINDS.find((k) => k.type === type) ?? SIMPLE_KINDS[1];
const dataOf = (t: Thing): SimpleData => t.data as SimpleData;

export function restitutionOf(t: Thing): number {
  const d = dataOf(t);
  const k = kindOf(t.type);
  return d.bounce ?? k.restitution ?? material(d.material).restitution;
}

export function muOf(t: Thing): number {
  const d = dataOf(t);
  return typeof d.mu === 'number' ? d.mu : material(d.material).mu;
}

function buildBody(k: SimpleKind, at: Vec, size: number, angle = 0, aspect = 1): Matter.Body {
  const sa = Math.sqrt(aspect);
  const b =
    k.shape === 'circle'
      ? circleBody(at.x, at.y, (k.r ?? 30) * size)
      : Bodies.rectangle(at.x, at.y, (k.w ?? 64) * size * sa, ((k.h ?? 64) * size) / sa, {
          frictionAir: 0,
          chamfer: { radius: Math.min(4, 3 * size) },
        });
  if (angle) Body.setAngle(b, angle);
  if (k.type === 'feather') plugin(b).dragWidth = (k.w ?? 80) * size;
  return b;
}

function configure(t: Thing): void {
  const b = mainBody(t)!;
  const d = dataOf(t);
  setMassKg(b, d.mass);
  applySurfaceProps(b, restitutionOf(t), muOf(t));
}

/** Half extents (px) for spawn clamping. */
function halfSize(k: SimpleKind, size: number, aspect = 1): { hx: number; hy: number } {
  const sa = Math.sqrt(aspect);
  return k.shape === 'circle'
    ? { hx: (k.r ?? 30) * size, hy: (k.r ?? 30) * size }
    : { hx: ((k.w ?? 64) * size * sa) / 2, hy: ((k.h ?? 64) * size) / sa / 2 };
}

export function clampSpawn(at: Vec, hx: number, hy: number): Vec {
  return { x: clamp(at.x, hx + 6, STAGE_W - hx - 6), y: clamp(at.y, hy + 6, GROUND_Y - hy - 1) };
}

function makeDef(k: SimpleKind): EquipmentDef {
  const def: EquipmentDef = {
    type: k.type,
    label: k.label,
    icon: k.icon,
    category: 'objects',
    synonyms: k.synonyms,
    menu: k.menu ?? true,
    layer: 'dynamic',
    create(ctx: EquipCtx, at: Vec, params: Record<string, unknown> = {}): Thing {
      const size = clamp(num(params.size, 1), 0.25, 4);
      const data: SimpleData = {
        mass: clamp(num(params.mass, k.mass), 0.001, MAX_MASS),
        material: str(params.material, k.material),
        bounce: typeof params.bounce === 'number' ? clamp(params.bounce, 0, 1) : null,
        mu: typeof params.mu === 'number' ? clamp(params.mu, 0, 2) : null,
        size,
        color: str(params.color, k.color),
      };
      if (typeof params.label === 'string') data.label = params.label;
      if (params.colorSet === true) data.colorSet = true;
      // "an ice block": a non-default material looks like it unless a colour was given.
      else if (
        typeof params.color !== 'string' &&
        data.material !== k.material &&
        data.material !== 'plastic'
      )
        data.color = material(data.material).color;
      if (k.shape === 'rect' && typeof params.aspect === 'number' && params.aspect !== 1)
        data.aspect = clamp(params.aspect, 0.1, 10);
      const t = makeThing(ctx, k.type, str(params.name, k.label), data);
      const hs = halfSize(k, size, data.aspect);
      const p = clampSpawn(at, hs.hx, hs.hy);
      t.bodies.push(buildBody(k, p, size, num(params.angle, 0), data.aspect));
      configure(t);
      if (params.v && typeof params.v === 'object') t.launchV = { ...(params.v as Vec) };
      // Equipped items float ("hover") until first grabbed; presets pass frozen without hover.
      const frozen = bool(params.frozen, false);
      const hover = bool(params.hover, false);
      if (frozen || hover) {
        setFrozen(t, true, ctx.world);
        t.hover = hover;
      }
      return t;
    },
    serialize: (t) => baseSerialize(t),
    deserialize(ctx: EquipCtx, s: SerializedThing): Thing {
      const t = def.create(ctx, { x: s.x, y: s.y }, { ...s.data, name: s.name });
      return applyBase(t, s);
    },
    draw: (g, t, rc) => drawSimple(g, t, rc, k),
    props: SIMPLE_PROPS,
    getProp(t, key) {
      const d = dataOf(t);
      if (key === 'frozen') return !!t.frozen;
      if (key === 'bounce') return restitutionOf(t);
      return d[key];
    },
    setProp(t, key, value, ctx) {
      const d = dataOf(t);
      const b = mainBody(t)!;
      switch (key) {
        case 'mass':
          d.mass = clamp(Number(value), 0.001, MAX_MASS);
          setMassKg(b, d.mass);
          break;
        case 'material':
          d.material = material(value).name;
          d.bounce = null;
          d.mu = null;
          // Look like the material (plastic = the item's own colour) unless a colour was chosen.
          if (!d.colorSet) d.color = d.material === 'plastic' ? k.color : material(d.material).color;
          applySurfaceProps(b, restitutionOf(t), muOf(t));
          break;
        case 'bounce':
          d.bounce = clamp(Number(value), 0, 1);
          applySurfaceProps(b, d.bounce, muOf(t));
          break;
        case 'size': {
          d.size = clamp(Number(value), 0.25, 4);
          const nb = buildBody(k, b.position, d.size, b.angle, d.aspect);
          const wasFrozen = !!t.frozen;
          const hover = t.hover;
          const v = { ...b.velocity };
          ctx.world.removeBody(b);
          t.bodies[0] = nb;
          t.frozen = false;
          configure(t);
          if (!wasFrozen) Body.setVelocity(nb, v);
          ctx.world.addBody(nb, t);
          if (wasFrozen) setFrozen(t, true, ctx.world);
          t.hover = hover;
          break;
        }
        case 'color':
          d.color = String(value);
          d.colorSet = true;
          break;
        case 'frozen':
          setFrozen(t, Boolean(value), ctx.world);
          break;
      }
    },
    readout: (t, rc) => motionReadout(mainBody(t)!, dataOf(t).mass, rc),
    twoHand(t, g, ctx) {
      // Resize (mass unchanged unless "scale mass with size"; spec 02 §5).
      const s0 = Number(g.start.props.size) || 1;
      const size = clamp(Math.round(s0 * g.scale * 20) / 20, 0.25, 4);
      if (size !== dataOf(t).size) def.setProp(t, 'size', size, ctx);
      if (g.scaleMass) def.setProp(t, 'mass', Number(g.start.props.mass) * (size / s0) ** 2, ctx);
      return `×${(size / s0).toFixed(1)}`;
    },
  };
  return def;
}

function drawSimple(c: CanvasRenderingContext2D, t: Thing, rc: RenderCtx, k: SimpleKind): void {
  const b = mainBody(t);
  if (!b) return;
  const d = dataOf(t);
  const color = d.color;
  const r = (b as Matter.Body & { circleRadius?: number }).circleRadius;
  const ts = rc.bigText ? 1.35 : 1;
  const w = b.bounds.max.x - b.bounds.min.x;
  floorShadow(c, b.position.x, w, GROUND_Y, GROUND_Y - b.bounds.max.y);
  // Spawn pop: scale 0.8 → 1 over 150 ms.
  const age = t.bornAt ? rc.now - t.bornAt : 1e9;
  const pop = rc.reducedMotion || age > 150 || age < 0 ? 1 : 0.8 + 0.2 * (age / 150);
  c.save();
  if (pop !== 1) {
    c.translate(b.position.x, b.position.y);
    c.scale(pop, pop);
    c.translate(-b.position.x, -b.position.y);
  }
  if (k.emoji) {
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    const s = k.shape === 'circle' ? (r ?? 30) * 2.1 : Math.max(k.w ?? 64, k.h ?? 64) * d.size * 1.05;
    c.font = `${s}px serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(k.icon, 0, s * 0.04);
    c.restore();
  } else if (k.type === 'feather') {
    const fw = (k.w ?? 80) * d.size;
    const fh = (k.h ?? 14) * d.size;
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    c.beginPath();
    c.ellipse(0, 0, fw / 2, fh / 2 + 3, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(248,245,236,.95)';
    c.fill();
    c.strokeStyle = '#b9b19c';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-fw / 2 - 6, 0);
    c.lineTo(fw / 2, 0);
    c.stroke();
    for (let i = -3; i <= 3; i++) {
      c.beginPath();
      c.moveTo(i * 9 * d.size, 0);
      c.lineTo((i * 9 + 6) * d.size, -fh / 2);
      c.moveTo(i * 9 * d.size, 0);
      c.lineTo((i * 9 + 6) * d.size, fh / 2);
      c.stroke();
    }
    c.restore();
  } else if (r) {
    pathBody(c, b);
    c.fillStyle = ballFill(c, b.position.x, b.position.y, r, color);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,.35)';
    c.lineWidth = OUTLINE;
    c.stroke();
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    if (k.type === 'bowling') {
      c.fillStyle = 'rgba(0,0,0,.55)';
      for (const [x, y] of [
        [-8, -12],
        [6, -14],
        [-1, -2],
      ]) {
        c.beginPath();
        c.arc(x * d.size, y * d.size, 4 * d.size, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      c.strokeStyle = 'rgba(255,255,255,.55)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(r * 0.85, 0);
      c.stroke();
    }
    c.restore();
  } else {
    pathBody(c, b);
    const g = c.createLinearGradient(b.bounds.min.x, b.bounds.min.y, b.bounds.max.x, b.bounds.max.y);
    g.addColorStop(0, shade(color, 0.18));
    g.addColorStop(1, shade(color, -0.28));
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,.35)';
    c.lineWidth = OUTLINE;
    c.stroke();
    c.save();
    c.translate(b.position.x, b.position.y);
    c.rotate(b.angle);
    c.fillStyle = 'rgba(20,14,6,.82)';
    c.font = `700 ${Math.round(14 * ts)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(k.type === 'custom' ? t.name.slice(0, 10) : massStr(d.mass), 0, 1);
    c.restore();
  }
  c.restore();
  // State outlines.
  if (t.hover) {
    pathBody(c, b);
    const a = rc.reducedMotion ? 0.55 : 0.35 + 0.3 * Math.sin(rc.now / 250);
    c.strokeStyle = `rgba(124,240,197,${a})`;
    c.lineWidth = 4;
    c.stroke();
  } else if (t.frozen) {
    pathBody(c, b);
    c.setLineDash([6, 5]);
    c.strokeStyle = 'rgba(200,225,255,.85)';
    c.lineWidth = 2;
    c.stroke();
    c.setLineDash([]);
  }
  if (r || k.emoji || k.type === 'feather') {
    const txt = (k.type === 'custom' ? `${t.name} · ` : '') + massStr(d.mass);
    tag(c, b.position.x, b.bounds.max.y + 5, txt, ts);
  }
}

export const SIMPLE_DEFS: EquipmentDef[] = SIMPLE_KINDS.map(makeDef);
for (const d of SIMPLE_DEFS) register(d);

export const isSimpleType = (type: string): boolean => SIMPLE_KINDS.some((k) => k.type === type);
