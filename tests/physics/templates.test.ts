import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { EventBus } from '../../src/core/events';
import { applySceneToLab } from '../../src/lessons/sceneIO';
import { parseLesson, type LessonJSON } from '../../src/lessons/schema';
import { TEMPLATE_DEFS, buildAllTemplates, templateMeta } from '../../src/lessons/templates';
import { resolveBoard } from '../../src/equipment/circuitBoard';
import { imageOf, opticFor, traceSource } from '../../src/equipment/opticsSources';

const DIR = resolve(import.meta.dirname, '../../src/lessons/templates');
const built = buildAllTemplates();
const UPDATE = !!process.env.UPDATE_TEMPLATES;

/** Sentences in speaker notes (decimals like 2.5 don't split). */
const sentences = (s: string) => s.split(/[.!?](?:\s+|$)/).filter((x) => x.trim().length > 0).length;

function sceneLab(l: LessonJSON, i: number): Lab {
  const lab = new Lab({ bus: new EventBus() });
  applySceneToLab(lab, l.scenes[i]);
  return lab;
}

describe('lesson templates (spec 05 §8)', () => {
  it('there are 10 templates and the JSON files match their builders', () => {
    expect(built.length).toBe(10);
    for (const l of built) {
      const file = resolve(DIR, `${l.id.replace(/^template-/, '')}.json`);
      const json = `${JSON.stringify(l, null, 2)}\n`;
      if (UPDATE || !existsSync(file)) writeFileSync(file, json);
      // Run `npm run templates` after changing a builder.
      expect(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).toBe(json);
    }
    // The library's picker list (so the app doesn't bundle the builders).
    const meta = `${JSON.stringify(templateMeta(), null, 2)}\n`;
    const idx = resolve(DIR, 'index.json');
    if (UPDATE || !existsSync(idx)) writeFileSync(idx, meta);
    expect(readFileSync(idx, 'utf8').replace(/\r\n/g, '\n')).toBe(meta);
  });

  for (const l of built) {
    describe(l.title, () => {
      it('is a valid lesson with notes, captions, steps and a predict card', () => {
        expect(() => parseLesson(JSON.parse(JSON.stringify(l)))).not.toThrow();
        expect(l.scenes.length).toBeGreaterThanOrEqual(2);
        expect(l.scenes.flatMap((s) => s.cards).length).toBeGreaterThanOrEqual(1);
        for (const s of l.scenes) {
          const n = sentences(s.notes);
          expect(n, `${s.id} notes have ${n} sentences`).toBeGreaterThanOrEqual(3);
          expect(n, `${s.id} notes have ${n} sentences`).toBeLessThanOrEqual(6);
          expect(s.caption?.text.length).toBeGreaterThan(5);
          expect(s.steps.length).toBeGreaterThanOrEqual(1);
          const ids = new Set(s.things.map((t) => t.id));
          const cards = new Set(s.cards.map((c) => c.id));
          for (const c of s.cards)
            if (c.answer !== undefined) expect(c.answer).toBeLessThan(c.options.length);
          for (const st of s.steps)
            for (const a of st.actions) {
              if (a.kind === 'show' || a.kind === 'hide')
                for (const id of a.ids) expect(ids.has(id), id).toBe(true);
              if (a.kind === 'release') for (const id of a.ids ?? []) expect(ids.has(id), id).toBe(true);
              if (a.kind === 'card') expect(cards.has(a.cardId), a.cardId).toBe(true);
            }
          for (const g of s.tools.graphs) expect(ids.has(g.thingId), g.thingId).toBe(true);
          if (s.tools.energy?.thingId) expect(ids.has(s.tools.energy.thingId)).toBe(true);
        }
      });

      it('every scene loads and runs 3 s with no exceptions and no NaN positions', () => {
        l.scenes.forEach((s, i) => {
          const lab = sceneLab(l, i);
          expect(lab.things.length, s.id).toBe(s.things.length);
          lab.release();
          expect(() => lab.steps(180)).not.toThrow();
          for (const t of lab.things) {
            const p = lab.position(t);
            expect(Number.isFinite(p.x) && Number.isFinite(p.y), `${s.id} ${t.name}`).toBe(true);
            for (const b of t.bodies)
              expect([b.position.x, b.position.y, b.velocity.x, b.velocity.y].every(Number.isFinite)).toBe(
                true,
              );
          }
        });
      });
    });
  }

  it('template numbers are physically right (circuits)', () => {
    const l = built.find((x) => x.id === 'template-circuits')!;
    const current = (lab: Lab, name: string, kind: string) => {
      const t = lab.things.find((x) => x.name === name || x.type === 'circuit')!;
      const s = resolveBoard(t);
      const parts = (t.data.parts as { id: string; kind: string }[]).filter((p) => p.kind === kind);
      return parts.map((p) => Math.abs(s.elements.get(p.id)!.I));
    };
    // Ohm: 6 V / 10 Ω = 0.6 A on the ammeter.
    const ohm = sceneLab(l, 0);
    expect(current(ohm, '', 'ammeter')[0]).toBeCloseTo(0.6, 3);
    // Series: 6 V / 24 Ω = 0.25 A; parallel: 0.5 A per bulb.
    const sp = sceneLab(l, 1);
    const boards = sp.things.filter((t) => t.type === 'circuit');
    const I = (t: (typeof boards)[number]) => {
      const s = resolveBoard(t);
      return (t.data.parts as { id: string; kind: string }[])
        .filter((p) => p.kind === 'bulb')
        .map((p) => Math.abs(s.elements.get(p.id)!.I));
    };
    const series = boards.find((t) => t.name === 'Series')!;
    const parallel = boards.find((t) => t.name === 'Parallel')!;
    expect(I(series).map((x) => +x.toFixed(3))).toEqual([0.25, 0.25]);
    expect(I(parallel).map((x) => +x.toFixed(3))).toEqual([0.5, 0.5]);
    // Short: the open switch leaves the bulb at 0.5 A; closing it shorts the battery.
    const sh = sceneLab(l, 2);
    const board = sh.things.find((t) => t.type === 'circuit')!;
    expect(current(sh, '', 'bulb')[0]).toBeCloseTo(0.5, 3);
    (board.data.parts as { kind: string; closed?: boolean }[]).find((p) => p.kind === 'switch')!.closed =
      true;
    expect(resolveBoard(board).short).toBe(true);
  });

  it('template numbers are physically right (optics, orbits, momentum)', () => {
    const op = built.find((x) => x.id === 'template-optics')!;
    // Lens: object at 2f → real, inverted, same-size image 3 m away.
    const lens = sceneLab(op, 1);
    const arrow = lens.things.find((t) => t.type === 'objectArrow')!;
    const img = imageOf(arrow, opticFor(arrow, lens.things)!)!;
    expect(img.dO).toBeCloseTo(3, 5);
    expect(img.dI).toBeCloseTo(3, 5);
    expect(img.real).toBe(true);
    expect(img.m).toBeCloseTo(-1, 5);
    // TIR: no light leaves through the prism's bottom face (y = centre + r/2).
    const tir = sceneLab(op, 3);
    const prism = tir.things.find((t) => t.type === 'prism')!;
    const box = tir.things.find((t) => t.type === 'rayBox')!;
    const segs = traceSource(box, tir.things);
    const base = (prism.data.at as { y: number }).y + 300 / Math.sqrt(3) / 2;
    expect(segs.length).toBeGreaterThanOrEqual(3);
    expect(segs.every((g) => Math.max(g.a.y, g.b.y) <= base + 1)).toBe(true);

    // Orbits: the circular satellite stays at r = 3 m (±3 %) for 6 s.
    const or = built.find((x) => x.id === 'template-orbits')!;
    const lab = sceneLab(or, 0);
    const planet = lab.position(lab.things.find((t) => t.type === 'orbit')!);
    const sat = lab.things.find((t) => t.name.startsWith('Circular'))!;
    lab.release();
    for (let i = 0; i < 360; i++) {
      lab.steps(1);
      const p = lab.position(sat);
      expect(Math.abs(Math.hypot(p.x - planet.x, p.y - planet.y) / 300 - 1)).toBeLessThan(0.03);
    }

    // Explosion: total momentum starts at zero.
    const mo = built.find((x) => x.id === 'template-momentum')!;
    const p = mo.scenes[1].things.reduce((sum, t) => {
      const m = Number(t.data.mass);
      return sum + m * (t.launchV?.x ?? 0);
    }, 0);
    expect(p).toBeCloseTo(0, 9);
  });

  it('template ids are unique and templates are listed in teaching order', () => {
    expect(new Set(built.map((l) => l.id)).size).toBe(10);
    expect(TEMPLATE_DEFS.map((d) => d.id)).toEqual([
      'kinematics',
      'newton',
      'friction',
      'energy',
      'momentum',
      'orbits',
      'shm',
      'waves',
      'optics',
      'circuits',
    ]);
    const sceneIds = built.flatMap((l) => l.scenes.map((s) => s.id));
    expect(new Set(sceneIds).size).toBe(sceneIds.length);
  });
});
