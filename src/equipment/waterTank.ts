import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, NEWTON, PX_PER_M, STAGE_W } from '../core/units';
import { area, buoyantForce, FLUIDS, fluidRho, polyCentroid, submerged } from '../physics/buoyancy';
import { applyBase, applySurfaceProps, baseSerialize, makeThing, num } from './base';
import { MATERIALS } from './materials';
import { readoutExtras } from './readoutFor';
import { register } from './registry';
import { AREAL_DENSITY } from './blob';

const { Bodies, Body } = Matter;

/** Water tank (spec 01 §5.8): buoyancy from the clipped submerged area + linear water drag (k = 3·m /s). */
const WALL = 12;
export const DRAG_K = 3;
/** Drawn (areal-density) shapes are treated as 10 cm thick. */
const BLOB_THICK = 0.1;

interface TankData extends Record<string, unknown> {
  /** Interior top-left (stage px). */
  origin: Vec;
  w: number;
  h: number;
  /** Fill fraction (0.1–1). */
  level: number;
  fluid: string;
}

const td = (t: Thing): TankData => t.data as TankData;

export interface BuoyInfo {
  Fb: number;
  frac: number;
  rhoObj: number;
  rhoF: number;
  /** Sim time it was computed (to drop stale info). */
  at: number;
}
const BUOY = new WeakMap<Thing, BuoyInfo>();
let simClock = 0;
export const buoyancyOf = (t: Thing): BuoyInfo | null => {
  const b = BUOY.get(t);
  return b && simClock - b.at < 0.1 ? b : null;
};

/** Density (kg/m³) of a thing: its material, else a drawn shape's areal density over 10 cm, else 1000. */
export function densityOf(t: Thing): number {
  const m = t.data.material;
  if (typeof m === 'string' && m in MATERIALS) return MATERIALS[m as keyof typeof MATERIALS].density;
  if (typeof t.data.rho === 'number') return t.data.rho;
  if (t.type === 'blob' || t.type === 'shape') return (Number(t.data.density) || AREAL_DENSITY) / BLOB_THICK;
  return 1000;
}

export const surfaceY = (t: Thing): number => td(t).origin.y + td(t).h * (1 - td(t).level);

function walls(d: TankData): Matter.Body[] {
  const { origin: o, w, h } = d;
  const mk = (x: number, y: number, bw: number, bh: number) => {
    const b = Bodies.rectangle(x, y, bw, bh, { isStatic: true });
    applySurfaceProps(b, 0.1, 0.5);
    return b;
  };
  return [
    mk(o.x - WALL / 2, o.y + h / 2, WALL, h + WALL * 2),
    mk(o.x + w + WALL / 2, o.y + h / 2, WALL, h + WALL * 2),
    mk(o.x + w / 2, o.y + h + WALL / 2, w + WALL * 2, WALL),
  ];
}

/** Apply buoyancy and drag to one body part list; returns {A_sub/A, F_b}. */
function immerse(
  t: Thing,
  tank: Thing,
  body: Matter.Body,
  g: number,
  dt: number,
): { frac: number; Fb: number } {
  const d = td(tank);
  const parts = body.parts.length > 1 ? body.parts.slice(1) : [body];
  let A = 0;
  let Asub = 0;
  let cx = 0;
  let cy = 0;
  const ys = surfaceY(tank);
  for (const p of parts) {
    const poly = p.vertices.map((v) => ({ x: v.x, y: v.y }));
    A += area(poly);
    const sub = submerged(poly, d.origin.x, d.origin.x + d.w, ys, d.origin.y + d.h);
    if (!sub.length) continue;
    const a = area(sub);
    const c = polyCentroid(sub);
    Asub += a;
    cx += c.x * a;
    cy += c.y * a;
  }
  if (A <= 0 || Asub <= 0) return { frac: 0, Fb: 0 };
  const frac = Math.min(1, Asub / A);
  const m = body.mass === Infinity ? 0 : bodyMassKg(body);
  const Fb = buoyantForce(fluidRho(d.fluid), densityOf(t), m, g, frac);
  const at = { x: cx / Asub, y: cy / Asub };
  // Linear water drag: F = −k·m·(A_sub/A)·v.
  const k = DRAG_K * m * frac;
  const vx = (body.velocity.x * 60) / PX_PER_M;
  const vy = (body.velocity.y * 60) / PX_PER_M;
  Body.applyForce(body, at, { x: -k * vx * NEWTON, y: (-Fb - k * vy) * NEWTON });
  Body.setAngularVelocity(body, body.angularVelocity * Math.max(0, 1 - DRAG_K * frac * dt));
  return { frac, Fb };
}

/** Matter mass → kg (setMassKg stores kg directly). */
const bodyMassKg = (b: Matter.Body) => b.mass;

const tank: EquipmentDef = {
  type: 'waterTank',
  label: 'Water tank',
  icon: '🛁',
  category: 'fluids',
  synonyms: [
    'water tank',
    'tank of water',
    'water',
    'buoyancy',
    'floating',
    'sink or float',
    'archimedes',
    'pool',
    'aquarium',
  ],
  hint: 'Things float when they are less dense than the fluid: F_b = ρ_f·g·V_sub.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const w = clamp(num(params.w, 560), 120, STAGE_W - 60);
    const h = clamp(num(params.h, 320), 80, GROUND_Y - 80);
    const d: TankData = {
      origin: (params.origin as Vec | undefined) ?? {
        x: clamp(Math.round(at.x - w / 2), 30, STAGE_W - w - 30),
        y: clamp(Math.round(GROUND_Y - WALL - h), 60, GROUND_Y - WALL - h),
      },
      w,
      h,
      level: clamp(num(params.level, 0.75), 0.1, 1),
      fluid: FLUIDS.some((f) => f.value === params.fluid) ? String(params.fluid) : 'water',
    };
    const t = makeThing(ctx, 'waterTank', 'Water tank', d);
    t.bodies.push(...walls(d));
    return t;
  },
  serialize: (t) => {
    const d = td(t);
    return baseSerialize(t, { origin: d.origin, w: d.w, h: d.h, level: d.level, fluid: d.fluid });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(tank.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt, ctx) {
    simClock = ctx.simTime;
    const g = ctx.world.g;
    for (const o of ctx.allThings()) {
      if (o === t || o.hidden || o.type === 'waterTank' || o.type === 'water') continue;
      let Fb = 0;
      let frac = 0;
      let n = 0;
      for (const b of o.bodies) {
        if (b.isStatic) continue;
        const r = immerse(o, t, b, g, dt);
        Fb += r.Fb;
        frac += r.frac;
        n++;
      }
      if (n && frac > 0)
        BUOY.set(o, { Fb, frac: frac / n, rhoObj: densityOf(o), rhoF: fluidRho(td(t).fluid), at: simClock });
    }
  },
  hitTest(t, p): Hit | null {
    const d = td(t);
    const o = d.origin;
    const inX = p.x >= o.x - WALL - 4 && p.x <= o.x + d.w + WALL + 4;
    const nearWall =
      inX &&
      p.y >= o.y - 6 &&
      p.y <= o.y + d.h + WALL + 4 &&
      (p.x < o.x + 6 || p.x > o.x + d.w - 6 || p.y > o.y + d.h - 6);
    return nearWall ? { thing: t, point: p, part: 'tank' } : null;
  },
  moveTo(t, p) {
    const d = td(t);
    const nx = clamp(Math.round(p.x - d.w / 2), 30, STAGE_W - d.w - 30);
    const ny = clamp(Math.round(p.y - d.h / 2), 60, GROUND_Y - WALL - d.h);
    const dx = nx - d.origin.x;
    const dy = ny - d.origin.y;
    d.origin = { x: nx, y: ny };
    for (const b of t.bodies) Body.setPosition(b, { x: b.position.x + dx, y: b.position.y + dy });
  },
  draw(c, t, rc) {
    const d = td(t);
    const o = d.origin;
    const fl = FLUIDS.find((f) => f.value === d.fluid) ?? FLUIDS[0];
    const ys = surfaceY(t);
    c.save();
    // Fluid with a gentle surface wave.
    c.fillStyle = `rgba(${fl.colour},.45)`;
    c.beginPath();
    c.moveTo(o.x, o.y + d.h);
    for (let x = 0; x <= d.w; x += 10) {
      const wave = rc.reducedMotion ? 0 : Math.sin(x / 40 + rc.simTime * 2) * 2.5;
      c.lineTo(o.x + x, ys + wave);
    }
    c.lineTo(o.x + d.w, o.y + d.h);
    c.closePath();
    c.fill();
    c.strokeStyle = `rgba(${fl.colour},.9)`;
    c.lineWidth = 2;
    c.stroke();
    // Glass walls.
    c.fillStyle = 'rgba(200,225,255,.35)';
    c.strokeStyle = 'rgba(200,225,255,.8)';
    c.lineWidth = 1.5;
    for (const b of t.bodies) {
      c.beginPath();
      b.vertices.forEach((v, i) => (i ? c.lineTo(v.x, v.y) : c.moveTo(v.x, v.y)));
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.font = `500 ${Math.round(12 * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.fillStyle = rc.theme.textDim;
    c.textAlign = 'left';
    c.fillText(`${fl.label} · ρ = ${fl.rho} kg/m³`, o.x + 6, o.y + d.h - 8);
    c.restore();
  },
  props: [
    {
      key: 'fluid',
      label: 'Fluid',
      kind: 'select',
      options: FLUIDS.map(({ value, label }) => ({ value, label })),
    },
    { key: 'level', label: 'Fill level', kind: 'number', min: 0.1, max: 1, step: 0.05 },
  ],
  getProp(t, key) {
    return td(t)[key];
  },
  setProp(t, key, value) {
    const d = td(t);
    if (key === 'fluid' && FLUIDS.some((f) => f.value === value)) d.fluid = String(value);
    else if (key === 'level') d.level = clamp(Number(value), 0.1, 1);
  },
  readout(t, rc) {
    const d = td(t);
    return [
      `${FLUIDS.find((f) => f.value === d.fluid)?.label}: ρ_f = ${rc.fmt(fluidRho(d.fluid), 'kg/m³')}`,
      'F_b = ρ_f·g·V_submerged',
    ];
  },
  position: (t) => ({ x: td(t).origin.x + td(t).w / 2, y: td(t).origin.y + td(t).h / 2 }),
  radius: (t) => Math.max(td(t).w, td(t).h) / 2,
};

register(tank);

// Per-object buoyancy lines (spec 01 §5.8): F_b, submerged %, floats / sinks.
readoutExtras.push((t, rc) => {
  const b = buoyancyOf(t);
  if (!b) return [];
  return [
    `F_b = ${rc.fmt(b.Fb, 'N')}  ·  ${Math.round(b.frac * 100)}% submerged`,
    `ρ = ${Math.round(b.rhoObj)} vs ρ_f = ${b.rhoF} kg/m³: ${b.rhoObj < b.rhoF ? 'floats' : 'sinks'}`,
  ];
});
