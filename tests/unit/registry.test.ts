import { describe, it, expect, afterAll } from 'vitest';
import Matter from 'matter-js';
import type { EquipmentDef, Thing } from '../../src/core/types';
import { register, unregister, getDef, findBySynonym, allDefs } from '../../src/equipment/registry';
import {
  applyBase,
  baseSerialize,
  circleBody,
  makeThing,
  mainBody,
  setFrozen,
  setMassKg,
  applySurfaceProps,
  num,
} from '../../src/equipment/base';
import { material, MATERIALS } from '../../src/equipment/materials';
import { Lab } from '../../src/sim/lab';
import { seqIds } from '../../src/core/ids';

const dummy: EquipmentDef = {
  type: 'dummy',
  label: 'Dummy',
  icon: '🧪',
  category: 'objects',
  synonyms: ['test thing', 'widget'],
  create(ctx, at, params) {
    const t = makeThing(ctx, 'dummy', 'Dummy', { mass: num(params?.mass, 2), color: '#fff' });
    const b = circleBody(at.x, at.y, 20);
    setMassKg(b, t.data.mass as number);
    applySurfaceProps(b, 0.5, 0.4);
    t.bodies.push(b);
    return t;
  },
  serialize: (t) => baseSerialize(t),
  deserialize(ctx, s) {
    const t = this.create(ctx, { x: s.x, y: s.y }, s.data);
    t.data = { ...s.data };
    return applyBase(t, s);
  },
  draw() {},
  props: [{ key: 'mass', label: 'Mass', unit: 'kg', kind: 'number' }],
  getProp: (t, k) => t.data[k],
  setProp(t, k, v) {
    t.data[k] = v;
    if (k === 'mass') setMassKg(mainBody(t)!, v as number);
  },
};

register(dummy);
afterAll(() => unregister('dummy'));

describe('equipment registry', () => {
  it('registers and rejects duplicates', () => {
    expect(getDef('dummy')).toBe(dummy);
    expect(() => register(dummy)).toThrow();
    expect(allDefs()).toContain(dummy);
  });

  it('finds by synonym (whole words, plurals)', () => {
    expect(findBySynonym('add a widget please')?.type).toBe('dummy');
    expect(findBySynonym('two widgets')?.type).toBe('dummy');
    expect(findBySynonym('test thing')?.type).toBe('dummy');
    expect(findBySynonym('widgetry')).toBeNull();
  });

  it('round-trips through serialize/deserialize', () => {
    const lab = new Lab({ ids: seqIds('x') });
    const t = lab.add('dummy', { x: 300, y: 400 }, { mass: 3 });
    lab.steps(10);
    const s = dummy.serialize(t);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    const lab2 = new Lab();
    lab2.loadThings([s]);
    const t2 = lab2.things[0];
    expect(t2.id).toBe(t.id);
    expect(dummy.serialize(t2)).toEqual(s);
    expect(mainBody(t2)!.mass).toBeCloseTo(3);
  });

  it('freeze keeps surface props and restores own values (setStatic gotcha)', () => {
    const lab = new Lab();
    const t: Thing = lab.add('dummy', { x: 300, y: 400 });
    const b = mainBody(t)!;
    setFrozen(t, true, lab.world);
    expect(b.isStatic).toBe(true);
    expect(b.friction).toBe(0);
    expect(b.restitution).toBe(0.5);
    setMassKg(b, 5);
    expect(b.isStatic).toBe(true);
    setFrozen(t, false, lab.world);
    expect(b.isStatic).toBe(false);
    expect(b.mass).toBeCloseTo(5);
    expect(b.restitution).toBe(0.5);
    expect(Number.isFinite(b.inertia)).toBe(true);
  });

  it('release unfreezes and applies launchV in m/s', () => {
    const lab = new Lab({ g: 0 });
    const t = lab.add('dummy', { x: 300, y: 400 });
    setFrozen(t, true, lab.world);
    t.launchV = { x: 3, y: 0 };
    expect(lab.release()).toBe(1);
    expect(mainBody(t)!.velocity.x).toBeCloseTo(5);
  });

  it('hit tests and free spots', () => {
    const lab = new Lab();
    const t = lab.add('dummy', { x: 300, y: 400 });
    expect(lab.thingAt({ x: 305, y: 400 })?.thing).toBe(t);
    expect(lab.thingAt({ x: 330, y: 400 })?.thing).toBe(t); // forgiving radius
    expect(lab.thingAt({ x: 600, y: 400 })).toBeNull();
    const p = lab.freeSpot(300, 400, 30);
    expect(Math.hypot(p.x - 300, p.y - 400)).toBeGreaterThan(40);
  });

  it('materials table', () => {
    expect(material('ice').mu).toBe(0.03);
    expect(material('nope')).toBe(MATERIALS.plastic);
    expect(Matter.Common).toBeTruthy();
  });
});
