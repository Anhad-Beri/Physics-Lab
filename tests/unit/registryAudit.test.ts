import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { allDefs, CATEGORIES, normText } from '../../src/equipment/registry';
import { RadialMenu, type MenuHost } from '../../src/app/menu';
import { Lab } from '../../src/sim/lab';
import { seqIds } from '../../src/core/ids';
import type { RenderCtx } from '../../src/core/types';
import { makeFmt } from '../../src/core/format';

/**
 * T131 audit (spec 01 §8, 05 §10): every equipment type is complete. Adding an item that misses
 * a field fails here, with the type named in the message.
 */
const host: MenuHost = {
  spawn: () => undefined,
  tool: () => undefined,
  experiment: () => undefined,
  experiments: () => [],
  hands: () => [],
  now: () => 0,
};

/** Every equip entry reachable in a category ring, across its pages. */
function ringTypes(cat: (typeof CATEGORIES)[number]['id']): string[] {
  const m = new RadialMenu(host);
  m.show();
  const out: string[] = [];
  for (let page = 0; page < 10; page++) {
    m.page = { kind: 'category', cat, page };
    const e = m.entries();
    for (const x of e) if (x.kind === 'equip' && x.ref) out.push(x.ref);
    expect(e.filter((x) => x.kind !== 'close').length, `${cat} page ${page} ring size`).toBeLessThanOrEqual(
      12,
    );
    if (!e.some((x) => x.kind === 'more')) break;
  }
  return out;
}

const defs = allDefs().filter((d) => d.type !== 'dummy');
const catIds = new Set(CATEGORIES.map((c) => c.id));

describe('equipment registry audit (T131)', () => {
  it('there is a sizeable registry', () => {
    expect(defs.length).toBeGreaterThan(30);
  });

  it.each(defs.map((d) => [d.type, d] as const))('%s: identity, category ring, synonyms', (type, d) => {
    expect(type, 'type id').toMatch(/^[a-z][a-zA-Z0-9]*$/);
    expect(d.label.trim(), `${type} label`).not.toBe('');
    expect(d.icon.trim(), `${type} icon`).not.toBe('');
    expect(catIds.has(d.category), `${type} category "${d.category}"`).toBe(true);
    expect(d.synonyms.length, `${type} synonyms`).toBeGreaterThan(0);
    for (const s of d.synonyms) expect(normText(s), `${type} synonym "${s}"`).not.toBe('');
    if (d.menu !== false) expect(ringTypes(d.category), `${type} in the ${d.category} ring`).toContain(type);
  });

  it('no label or synonym points at two different types', () => {
    // Internal type ids may be shadowed on purpose: "string" means a rope in mechanics phrasing
    // ("hang a ball on a string"); the vibrating string answers to "wave string" / "standing wave".
    const SHADOWED_IDS: Record<string, string> = { string: 'rope' };
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const d of defs)
      for (const s of new Set([d.label, ...d.synonyms].map(normText))) {
        const o = owner.get(s);
        if (o && o !== d.type) clashes.push(`"${s}": ${o} / ${d.type}`);
        else owner.set(s, d.type);
      }
    expect(clashes).toEqual([]);
    for (const d of defs) {
      const o = owner.get(normText(d.type));
      if (o && o !== d.type) expect(SHADOWED_IDS[d.type], `type id "${d.type}" is a phrase of ${o}`).toBe(o);
    }
  });

  it.each(defs.map((d) => [d.type, d] as const))(
    '%s: props, readout and serializer round-trip',
    (type, d) => {
      const lab = new Lab({ ids: seqIds() });
      const t = lab.add(type, { x: 800, y: 400 });
      // Props: each has a key + label, reads a value, and accepts its own value back.
      expect(Array.isArray(d.props), `${type} props`).toBe(true);
      for (const p of d.propsFor?.(t) ?? d.props) {
        expect(p.key, `${type} prop key`).toBeTruthy();
        expect(p.label, `${type}.${p.key} label`).toBeTruthy();
        const v = d.getProp(t, p.key);
        if (v !== undefined) expect(() => d.setProp(t, p.key, v, lab), `${type}.${p.key} set`).not.toThrow();
      }
      // Readouts: things with physical state show numbers; all return strings.
      if (d.readout) {
        const lines = d.readout(t, { fmt: makeFmt(), g: 9.81, things: lab.things } as unknown as RenderCtx);
        expect(Array.isArray(lines), `${type} readout`).toBe(true);
      }
      // Serializer: save → load → save gives the same JSON.
      lab.step();
      const s1 = lab.serializeThings();
      const lab2 = new Lab({ ids: seqIds() });
      lab2.loadThings(JSON.parse(JSON.stringify(s1)));
      expect(lab2.serializeThings(), `${type} serializer round-trip`).toEqual(s1);
    },
  );
});
