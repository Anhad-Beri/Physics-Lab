import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, PropDef, RenderCtx, SerializedThing, Thing, Vec } from '../core/types';
import { clamp, deg, dist, rad } from '../core/math';
import { GROUND_Y, STAGE_W } from '../core/units';
import { applyBase, baseSerialize, bool, mainBody, makeThing, num } from './base';
import { register } from './registry';
import { pathBody, withAlpha } from '../render/draw';

const { Bodies, Body } = Matter;

/** Ramp acceleration a = g(sinθ − μcosθ), or 0 when friction holds (tanθ ≤ μ). */
export function rampAccel(g: number, thetaDeg: number, mu: number): { a: number; holds: boolean } {
  const th = rad(thetaDeg);
  const holds = Math.tan(th) <= mu;
  return { a: holds ? 0 : g * (Math.sin(th) - mu * Math.cos(th)), holds };
}

interface SurfaceData extends Record<string, unknown> {
  /** Length (px). */
  len: number;
  /** Thickness (px). */
  thick: number;
  /** Tilt in degrees (ramp: 5–70, magnitude; walls: any). */
  angle: number;
  mu: number;
  /** Ramp only: left side lower instead of right. */
  flip?: boolean;
}

const dataOf = (t: Thing): SurfaceData => t.data as SurfaceData;

/** Matter angle (radians) for a surface thing. Positive angle → right side lower on screen. */
function bodyAngle(t: Thing): number {
  const d = dataOf(t);
  const a = rad(d.angle);
  return t.type === 'ramp' && d.flip ? -a : a;
}

function rebuild(t: Thing, ctx: EquipCtx | null, at?: Vec): void {
  const d = dataOf(t);
  const old = mainBody(t);
  const p = at ?? (old ? { ...old.position } : { x: 800, y: 600 });
  const b = Bodies.rectangle(p.x, p.y, d.len, d.thick, {
    isStatic: true,
    chamfer: { radius: Math.min(4, d.thick / 3) },
  });
  Body.setAngle(b, bodyAngle(t));
  // isStatic forces friction 1 / restitution 0: set surface props after creation.
  b.friction = 0;
  b.frictionStatic = 0;
  b.restitution = 0;
  (b.plugin as { mu?: number }).mu = d.mu;
  if (old && ctx) ctx.world.removeBody(old);
  t.bodies[0] = b;
  if (old && ctx) ctx.world.addBody(b, t);
}

/** Endpoints of a surface (stage px). */
export function surfaceEnds(t: Thing): [Vec, Vec] {
  const b = mainBody(t)!;
  const d = dataOf(t);
  const a = b.angle;
  const hx = (Math.cos(a) * d.len) / 2;
  const hy = (Math.sin(a) * d.len) / 2;
  return [
    { x: b.position.x - hx, y: b.position.y - hy },
    { x: b.position.x + hx, y: b.position.y + hy },
  ];
}

/** Top surface point at a fraction along the surface (0 = left end), offset by h along the normal. */
export function surfacePoint(t: Thing, s: number, h = 0): Vec {
  const b = mainBody(t)!;
  const d = dataOf(t);
  const a = b.angle;
  const along = { x: Math.cos(a), y: Math.sin(a) };
  const n = { x: Math.sin(a), y: -Math.cos(a) };
  const off = (s - 0.5) * d.len;
  return {
    x: b.position.x + along.x * off + n.x * (d.thick / 2 + h),
    y: b.position.y + along.y * off + n.y * (d.thick / 2 + h),
  };
}

interface SurfaceKind {
  type: 'ramp' | 'wall' | 'platform';
  label: string;
  icon: string;
  synonyms: string[];
  len: number;
  thick: number;
  angle: number;
  mu: number;
  category: 'mechanics' | 'draw';
}

const KINDS: SurfaceKind[] = [
  {
    type: 'ramp',
    label: 'Ramp',
    icon: '📐',
    synonyms: ['incline', 'inclined plane', 'slope', 'wedge'],
    len: 420,
    thick: 18,
    angle: 25,
    mu: 0.2,
    category: 'mechanics',
  },
  {
    type: 'wall',
    label: 'Wall',
    icon: '🧱',
    synonyms: ['barrier', 'divider'],
    len: 200,
    thick: 14,
    angle: 90,
    mu: 0.3,
    category: 'mechanics',
  },
  {
    type: 'platform',
    label: 'Platform',
    icon: '➖',
    synonyms: ['shelf', 'ledge', 'floor', 'table', 'plank'],
    len: 260,
    thick: 14,
    angle: 0,
    mu: 0.3,
    category: 'mechanics',
  },
];

function propsFor(k: SurfaceKind): PropDef[] {
  const p: PropDef[] = [];
  if (k.type === 'ramp')
    p.push({ key: 'angle', label: 'Angle θ', unit: '°', kind: 'number', min: 5, max: 70, step: 5 });
  else p.push({ key: 'angle', label: 'Angle', unit: '°', kind: 'number', min: -90, max: 90, step: 5 });
  p.push({ key: 'mu', label: 'Friction μ', kind: 'number', min: 0, max: 1, step: 0.05 });
  p.push({ key: 'length', label: 'Length', unit: 'm', kind: 'number', min: 0.5, max: 12, step: 0.25 });
  if (k.type === 'ramp') p.push({ key: 'flip', label: 'Flip direction', kind: 'toggle' });
  return p;
}

function makeDef(k: SurfaceKind): EquipmentDef {
  const def: EquipmentDef = {
    type: k.type,
    label: k.label,
    icon: k.icon,
    category: k.category,
    synonyms: k.synonyms,
    layer: 'static',
    create(ctx, at, params = {}) {
      const d: SurfaceData = {
        len: clamp(num(params.len, k.len), 20, 1600),
        thick: num(params.thick, k.thick),
        angle: k.type === 'ramp' ? clamp(num(params.angle, k.angle), 5, 70) : num(params.angle, k.angle),
        mu: clamp(num(params.mu, k.mu), 0, 1),
      };
      if (k.type === 'ramp') d.flip = bool(params.flip, false);
      const t = makeThing(ctx, k.type, k.label, d);
      // Keep the whole surface on the stage and above the ground.
      const a = rad(d.angle);
      const hx = Math.abs(Math.cos(a) * d.len) / 2 + 10;
      const hy = Math.abs(Math.sin(a) * d.len) / 2 + d.thick;
      const p = { x: clamp(at.x, hx, STAGE_W - hx), y: clamp(at.y, hy, GROUND_Y - hy) };
      rebuild(t, null, p);
      return t;
    },
    serialize: (t) => baseSerialize(t),
    deserialize(ctx: EquipCtx, s: SerializedThing) {
      const t = def.create(ctx, { x: s.x, y: s.y }, s.data);
      Body.setPosition(mainBody(t)!, { x: s.x, y: s.y });
      return applyBase(t, s);
    },
    draw: (g, t, rc) => drawSurface(g, t, rc),
    props: propsFor(k),
    getProp(t, key) {
      const d = dataOf(t);
      if (key === 'length') return d.len / 100;
      return d[key];
    },
    setProp(t, key, value, ctx) {
      const d = dataOf(t);
      if (key === 'angle')
        d.angle = k.type === 'ramp' ? clamp(Number(value), 5, 70) : clamp(Number(value), -90, 90);
      else if (key === 'mu') d.mu = clamp(Number(value), 0, 1);
      else if (key === 'length') d.len = clamp(Number(value) * 100, 20, 1600);
      else if (key === 'flip') d.flip = Boolean(value);
      rebuild(t, ctx);
    },
    readout(t, rc) {
      const d = dataOf(t);
      if (k.type !== 'ramp') return [`length = ${rc.fmt(d.len / 100, 'm')}`, `μ = ${d.mu.toFixed(2)}`];
      const r = rampAccel(rc.g, d.angle, d.mu);
      return [
        `θ = ${d.angle}°  ·  μ = ${d.mu.toFixed(2)}`,
        r.holds
          ? `holds: tanθ = ${Math.tan(rad(d.angle)).toFixed(2)} ≤ μ`
          : `a = g(sinθ − μcosθ) = ${rc.fmt(r.a, 'm/s²')}`,
      ];
    },
    moveTo(t, p) {
      Body.setPosition(mainBody(t)!, p);
    },
    twoHand(t, a, b) {
      const d = dataOf(t);
      const ang = deg(Math.atan2(b.y - a.y, b.x - a.x));
      const len = clamp(dist(a, b), 60, 1600);
      if (k.type === 'ramp') {
        const mag = Math.abs(ang) > 90 ? 180 - Math.abs(ang) : Math.abs(ang);
        d.angle = clamp(Math.round(mag), 5, 70);
        // Right side lower when the right hand is lower.
        const right = a.x > b.x ? a : b;
        const left = a.x > b.x ? b : a;
        d.flip = right.y < left.y;
      } else {
        d.angle = Math.round(ang > 90 ? ang - 180 : ang < -90 ? ang + 180 : ang);
      }
      d.len = len;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const old = mainBody(t)!;
      Body.setPosition(old, mid);
      Body.setAngle(old, bodyAngle(t));
      return `×${(len / k.len).toFixed(1)} · ${d.angle}°`;
    },
  };
  return def;
}

function drawSurface(c: CanvasRenderingContext2D, t: Thing, rc: RenderCtx): void {
  const b = mainBody(t);
  if (!b) return;
  const d = dataOf(t);
  pathBody(c, b);
  if (t.type === 'ramp') {
    const g = c.createLinearGradient(b.bounds.min.x, b.bounds.min.y, b.bounds.max.x, b.bounds.max.y);
    g.addColorStop(0, '#d9a066');
    g.addColorStop(1, '#8c5a2b');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,.4)';
    c.lineWidth = 2;
    c.stroke();
    // Support triangle under the ramp to read as an incline.
    const [l, r] = surfaceEnds(t);
    const low = l.y > r.y ? l : r;
    const high = l.y > r.y ? r : l;
    c.beginPath();
    c.moveTo(high.x, high.y + d.thick / 2);
    c.lineTo(high.x, Math.max(low.y, high.y) + d.thick / 2);
    c.lineTo(low.x, low.y + d.thick / 2);
    c.closePath();
    c.fillStyle = 'rgba(217,160,102,.13)';
    c.fill();
    c.font = `700 ${Math.round(13 * (rc.bigText ? 1.35 : 1))}px system-ui, sans-serif`;
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'bottom';
    c.fillText(`${d.angle}°`, low.x + (high.x > low.x ? 34 : -34), low.y - 4);
  } else {
    c.fillStyle = withAlpha('#e8eeff', 0.88);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,.3)';
    c.lineWidth = 1;
    c.stroke();
  }
}

export const SURFACE_DEFS = KINDS.map(makeDef);
for (const d of SURFACE_DEFS) register(d);
