import type { EquipCtx, EquipmentDef, SerializedThing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, STAGE_W } from '../core/units';
import { applyBase, applySurfaceProps, baseSerialize, circleBody, makeThing, num, setMassKg } from './base';
import { register } from './registry';

/** Water particles (spec 01 §5.8): ≤ 200 small low-friction circles (r 6), blue, no restitution. */
export const DROP_R = 6;
export const MAX_DROPS = 200;
const DROP_MASS = 0.01;

/** A loose block of drop positions centred on `at` (for a "pour" from the menu). */
export function dropBlock(at: Vec, n: number): Vec[] {
  const cols = Math.ceil(Math.sqrt(n * 1.5));
  const pitch = DROP_R * 2 + 1;
  return Array.from({ length: n }, (_, i) => ({
    x: clamp(
      at.x + ((i % cols) - cols / 2) * pitch + (Math.floor(i / cols) % 2) * 3,
      DROP_R,
      STAGE_W - DROP_R,
    ),
    y: clamp(at.y - Math.floor(i / cols) * pitch, DROP_R, GROUND_Y - DROP_R - 1),
  }));
}

const water: EquipmentDef = {
  type: 'water',
  label: 'Water particles',
  icon: '💧',
  category: 'fluids',
  synonyms: ['water drops', 'water particles', 'pour water', 'droplets', 'liquid'],
  hint: 'A pour of small water drops. Tip: use “Fill with water” on a container.',
  layer: 'dynamic',
  create(ctx, at, params = {}) {
    const spots = Array.isArray(params.spots)
      ? (params.spots as Vec[]).slice(0, MAX_DROPS)
      : dropBlock(at, clamp(Math.round(num(params.count, 120)), 1, MAX_DROPS));
    const t = makeThing(ctx, 'water', 'Water', { count: spots.length });
    for (const p of spots) {
      const b = circleBody(p.x, p.y, DROP_R);
      setMassKg(b, DROP_MASS);
      applySurfaceProps(b, 0, 0.02);
      t.bodies.push(b);
    }
    return t;
  },
  serialize(t) {
    // Drops are saved where they are now.
    return baseSerialize(t, {
      spots: t.bodies.map((b) => ({ x: Math.round(b.position.x), y: Math.round(b.position.y) })),
    });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(water.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  hitTest(t, p) {
    for (const b of t.bodies)
      if (Math.hypot(p.x - b.position.x, p.y - b.position.y) < DROP_R + 4)
        return { thing: t, point: p, body: b };
    return null;
  },
  draw(c, t) {
    c.save();
    c.fillStyle = 'rgba(90,160,240,.85)';
    c.beginPath();
    for (const b of t.bodies) {
      c.moveTo(b.position.x + DROP_R + 1.5, b.position.y);
      c.arc(b.position.x, b.position.y, DROP_R + 1.5, 0, Math.PI * 2);
    }
    c.fill();
    c.restore();
  },
  props: [],
  getProp: () => undefined,
  setProp: () => undefined,
  readout: (t) => [`${t.bodies.length} drops`],
};

register(water);
