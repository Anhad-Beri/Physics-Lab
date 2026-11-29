import Matter from 'matter-js';
import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp, dist, rad } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';
import { MASS_STEPS } from './simple';
import { shade, structureOf, withAlpha } from '../render/draw';

const { Body } = Matter;

/** Barrel length and pivot height above the ground (px). */
export const BARREL = 60;
const PIVOT_H = 34;
/** Fired balls kept on stage per launcher. */
const KEEP_SHOTS = 3;

interface LauncherData extends Record<string, unknown> {
  /** Pivot x (the launcher sits on the ground). */
  x: number;
  /** Elevation (degrees, 0–90). */
  angle: number;
  /** Launch speed (m/s). */
  v0: number;
  /** Projectile mass (kg). */
  mass: number;
  /** Strobe the projectile on fire. */
  strobe: boolean;
  /** Ids of the balls this launcher fired (oldest first). */
  shots: string[];
}

const ld = (t: Thing): LauncherData => t.data as LauncherData;

export const pivotOf = (t: Thing): Vec => ({ x: ld(t).x, y: GROUND_Y - PIVOT_H });

/** The muzzle (where projectiles start). */
export function muzzle(t: Thing): Vec {
  const p = pivotOf(t);
  const a = rad(ld(t).angle);
  return { x: p.x + BARREL * Math.cos(a), y: p.y - BARREL * Math.sin(a) };
}

/** Same-height predictions (spec 01 §5.4): range R, max height H, flight time t. */
export function projectile(v0: number, deg: number, g: number): { R: number; H: number; t: number } {
  const a = rad(deg);
  if (g <= 0) return { R: Infinity, H: Infinity, t: Infinity };
  return {
    R: (v0 * v0 * Math.sin(2 * a)) / g,
    H: (v0 * v0 * Math.sin(a) ** 2) / (2 * g),
    t: (2 * v0 * Math.sin(a)) / g,
  };
}

/** Analytic path from the muzzle (stage px) until it reaches the ground or leaves the stage. */
export function trajectory(t: Thing, g: number, n = 60): Vec[] {
  const d = ld(t);
  const m = muzzle(t);
  const a = rad(d.angle);
  const vx = d.v0 * Math.cos(a);
  const vy = d.v0 * Math.sin(a);
  const pts: Vec[] = [];
  // Time to reach the ground (the muzzle is above it).
  const h = (GROUND_Y - m.y) / PX_PER_M;
  const tEnd = g > 0 ? (vy + Math.sqrt(vy * vy + 2 * g * h)) / g : 3;
  for (let i = 0; i <= n; i++) {
    const s = (tEnd * i) / n;
    const p = { x: m.x + vx * s * PX_PER_M, y: m.y - (vy * s - 0.5 * g * s * s) * PX_PER_M };
    pts.push(p);
    if (p.x < 0 || p.x > STAGE_W) break;
  }
  return pts;
}

/** Fire: a ball from the muzzle at v0 along the barrel (trail on; strobe if set). */
export function fire(t: Thing, ctx: EquipCtx): Thing | null {
  if (!ctx.spawn) return null;
  const d = ld(t);
  const m = muzzle(t);
  const ball = ctx.spawn('ball', m, { mass: d.mass, size: 0.5, material: 'steel' });
  ball.data.trail = true;
  if (d.strobe) ball.data.strobe = true;
  const a = rad(d.angle);
  const v = (d.v0 * PX_PER_M) / 60; // m/s → px/step
  Body.setVelocity(ball.bodies[0], { x: v * Math.cos(a), y: -v * Math.sin(a) });
  d.shots = [...d.shots.filter((id) => ctx.getThing(id)), ball.id];
  while (d.shots.length > KEEP_SHOTS) {
    const old = d.shots.shift()!;
    ctx.remove?.(old);
  }
  return ball;
}

const launcher: EquipmentDef = {
  type: 'launcher',
  label: 'Launcher',
  icon: '🎯',
  category: 'mechanics',
  synonyms: ['cannon', 'projectile launcher', 'projectile', 'catapult', 'launchers'],
  hint: 'Tap the cannon, 👍 or Space to fire. Drag the barrel to aim.',
  layer: 'static',
  create(_ctx, at, params = {}) {
    const d: LauncherData = {
      x: clamp(num(params.x, at.x), 60, STAGE_W - 60),
      angle: clamp(num(params.angle, 45), 0, 90),
      v0: clamp(num(params.v0, num(params.speed, 8)), 1, 20),
      mass: clamp(num(params.mass, 0.5), 0.005, 100),
      strobe: params.strobe === true,
      shots: [],
    };
    return makeThing(_ctx, 'launcher', 'Launcher', d);
  },
  serialize: (t) => {
    const d = ld(t);
    return baseSerialize(t, { x: d.x, angle: d.angle, v0: d.v0, mass: d.mass, strobe: d.strobe });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(launcher.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  hitTest(t, p): Hit | null {
    const piv = pivotOf(t);
    const m = muzzle(t);
    // Barrel: aim by dragging it.
    const ab = { x: m.x - piv.x, y: m.y - piv.y };
    const u = clamp(((p.x - piv.x) * ab.x + (p.y - piv.y) * ab.y) / (BARREL * BARREL), 0, 1.15);
    if (u > 0.45 && dist(p, { x: piv.x + ab.x * u, y: piv.y + ab.y * u }) < 16)
      return { thing: t, point: p, part: 'barrel' };
    if (Math.abs(p.x - piv.x) < 34 && p.y > piv.y - 22 && p.y <= GROUND_Y + 2)
      return { thing: t, point: p, part: 'base' };
    return null;
  },
  partAt(t, part) {
    return part === 'barrel' ? muzzle(t) : pivotOf(t);
  },
  moveTo(t, p, part) {
    const d = ld(t);
    if (part === 'barrel') {
      const piv = pivotOf(t);
      const deg = (Math.atan2(piv.y - p.y, p.x - piv.x) * 180) / Math.PI;
      d.angle = clamp(Math.round(deg), 0, 90);
    } else d.x = clamp(p.x, 60, STAGE_W - 60);
  },
  onTap(t, hit, ctx) {
    fire(t, ctx);
    return hit.part === 'barrel'; // tapping the base also selects it
  },
  draw(c, t, rc) {
    const d = ld(t);
    const piv = pivotOf(t);
    const st = structureOf(rc.theme);
    // Trajectory preview (analytic, no air).
    const path = trajectory(t, rc.g);
    c.save();
    c.setLineDash([6, 6]);
    c.strokeStyle = withAlpha(rc.theme.accent, 0.55);
    c.lineWidth = 2;
    c.beginPath();
    path.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.stroke();
    c.restore();
    // Barrel.
    c.save();
    c.translate(piv.x, piv.y);
    c.rotate(-rad(d.angle));
    const gr = c.createLinearGradient(0, -11, 0, 11);
    gr.addColorStop(0, shade('#6b7a90', 0.25));
    gr.addColorStop(1, shade('#6b7a90', -0.3));
    c.fillStyle = gr;
    c.beginPath();
    c.roundRect(-8, -11, BARREL + 8, 22, 5);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,.45)';
    c.lineWidth = 2;
    c.stroke();
    c.restore();
    // Base + wheel.
    c.fillStyle = withAlpha(st, 0.35);
    c.strokeStyle = withAlpha(st, 0.9);
    c.lineWidth = 2 * (rc.theme.lineBoost ?? 1);
    c.beginPath();
    c.moveTo(piv.x - 30, GROUND_Y);
    c.lineTo(piv.x - 14, piv.y);
    c.lineTo(piv.x + 14, piv.y);
    c.lineTo(piv.x + 30, GROUND_Y);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(piv.x, piv.y, 7, 0, Math.PI * 2);
    c.fillStyle = st;
    c.fill();
    // Angle label.
    const fs = Math.round(12 * (rc.bigText ? 1.35 : 1));
    c.font = `600 ${fs}px system-ui, sans-serif`;
    c.fillStyle = rc.theme.text;
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.fillText(`${Math.round(d.angle)}° · ${rc.fmt(d.v0, 'm/s')}`, piv.x, GROUND_Y + 6);
  },
  props: [
    { key: 'angle', label: 'Angle θ', unit: '°', kind: 'number', min: 0, max: 90, step: 5 },
    { key: 'v0', label: 'Speed v₀', unit: 'm/s', kind: 'number', min: 1, max: 20, step: 0.5 },
    { key: 'mass', label: 'Ball mass', unit: 'kg', kind: 'list', list: MASS_STEPS },
    { key: 'strobe', label: 'Strobe on fire', kind: 'toggle' },
    { key: 'fire', label: '🎯 Fire', kind: 'action' },
  ],
  getProp(t, key) {
    return ld(t)[key];
  },
  setProp(t, key, value, ctx) {
    const d = ld(t);
    if (key === 'fire') fire(t, ctx);
    else if (key === 'angle') d.angle = clamp(Number(value), 0, 90);
    else if (key === 'v0') d.v0 = clamp(Number(value), 1, 20);
    else if (key === 'mass') d.mass = clamp(Number(value), 0.005, 100);
    else if (key === 'strobe') d.strobe = Boolean(value);
  },
  readout(t, rc) {
    const d = ld(t);
    const p = projectile(d.v0, d.angle, rc.g);
    return [
      `θ = ${Math.round(d.angle)}°  ·  v₀ = ${rc.fmt(d.v0, 'm/s')}`,
      `R = v₀²·sin2θ/g = ${rc.fmt(p.R, 'm')}`,
      `H = v₀²·sin²θ/2g = ${rc.fmt(p.H, 'm')}`,
      `t = 2v₀·sinθ/g = ${rc.fmt(p.t, 's')}`,
    ];
  },
  twoHand(t, g) {
    const d = ld(t);
    d.angle = clamp(Math.round(Number(g.start.props.angle) - (g.rotation * 180) / Math.PI), 0, 90);
    return `θ = ${d.angle}°`;
  },
  position: (t) => pivotOf(t),
  radius: () => 50,
};

register(launcher);
