import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { allDefs, getDef } from '../../src/equipment/registry';
import type { PropDef } from '../../src/core/types';
import { Lab } from '../../src/sim/lab';
import { EventBus } from '../../src/core/events';
import { SerializedThingSchema } from '../../src/lessons/schema';

/**
 * Spec 05 §1: for every registry type, create → serialize → deserialize → serialize gives identical
 * JSON. New equipment joins this test automatically through the registry.
 */
const types = allDefs().map((d) => d.type);

function roundTrip(type: string) {
  const a = new Lab({ bus: new EventBus() });
  a.add(type, { x: 800, y: 400 }, {});
  const first = JSON.parse(JSON.stringify(a.serializeThings()));
  for (const s of first) SerializedThingSchema.parse(s);
  const b = new Lab({ bus: new EventBus() });
  b.loadThings(first);
  const second = JSON.parse(JSON.stringify(b.serializeThings()));
  return { first, second };
}

/** A non-default value for each editable prop (so serialize must carry it, not just defaults). */
function tweak(p: PropDef, cur: unknown): unknown {
  switch (p.kind) {
    case 'number': {
      const lo = p.min ?? 0;
      const hi = p.max ?? lo + 10;
      const v = lo + (hi - lo) * 0.37;
      return p.step ? Math.round(v / p.step) * p.step : v;
    }
    case 'list':
      return p.list?.[Math.min(1, (p.list?.length ?? 1) - 1)] ?? cur;
    case 'toggle':
      return !cur;
    case 'select':
      return p.options?.find((o) => o.value !== cur)?.value ?? cur;
    case 'color':
      return '#ff8800';
    default:
      return undefined;
  }
}

function tweakedRoundTrip(type: string) {
  const a = new Lab({ bus: new EventBus() });
  const t = a.add(type, { x: 800, y: 400 }, {});
  const def = getDef(type)!;
  for (const p of def.props) {
    const v = tweak(p, t.data[p.key]);
    if (v === undefined) continue;
    try {
      def.setProp(t, p.key, v, a);
    } catch {
      // A prop that refuses a value in this context keeps its default.
    }
  }
  const first = JSON.parse(JSON.stringify(a.serializeThings()));
  const b = new Lab({ bus: new EventBus() });
  b.loadThings(first);
  return { first, second: JSON.parse(JSON.stringify(b.serializeThings())) };
}

describe('serializer round-trip over the whole registry (spec 05 §1)', () => {
  it('the registry is not empty', () => {
    expect(types.length).toBeGreaterThan(20);
  });
  it.each(types)('%s', (type) => {
    const { first, second } = roundTrip(type);
    expect(first.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
  });
  it.each(types)('%s with non-default props', (type) => {
    const { first, second } = tweakedRoundTrip(type);
    expect(second).toEqual(first);
  });
  it('a mixed scene (every type at once, incl. connectors attached to bodies)', () => {
    const a = new Lab({ bus: new EventBus() });
    types.forEach((type, i) =>
      a.add(type, { x: 100 + (i % 12) * 120, y: 200 + Math.floor(i / 12) * 220 }, {}),
    );
    const first = JSON.parse(JSON.stringify(a.serializeThings()));
    const b = new Lab({ bus: new EventBus() });
    b.loadThings(first);
    expect(JSON.parse(JSON.stringify(b.serializeThings()))).toEqual(first);
  });
});
