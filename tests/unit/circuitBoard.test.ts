import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { resolveBoard, solutionOf } from '../../src/equipment/circuitBoard';
import {
  addPart,
  boardHit,
  gpToPx,
  rotatePart,
  simpleCircuit,
  tidyWires,
  toCircuit,
  type BoardData,
} from '../../src/circuit/board';
import { BATTERY_R, WIRE_R } from '../../src/circuit/model';
import { presetScene } from '../../src/lessons/presets';
import { testRc } from '../fixtures/rc';

const blank = (): BoardData => ({
  origin: { x: 100, y: 100 },
  cols: 12,
  rows: 7,
  parts: [],
  sel: null,
  electron: false,
  next: 1,
});

describe('circuit board model (spec 01 §5.5)', () => {
  it('terminals on the same grid point are joined', () => {
    const d = blank();
    simpleCircuit(d);
    const c = toCircuit(d);
    expect(c.elements.length).toBe(8);
    // Every terminal of the closed loop meets exactly one other.
    expect(c.joins.length).toBe(8);
  });

  it('simple circuit: I = V/(R + r + wires); switch off → 0', () => {
    const lab = new Lab();
    const t = lab.add('circuit', { x: 800, y: 400 }, { preset: 'simple' });
    const d = t.data as BoardData;
    const bulb = d.parts.find((p) => p.kind === 'bulb')!;
    const s = solutionOf(t)!;
    const wires = d.parts.filter((p) => p.kind === 'wire' || p.kind === 'switch').length;
    const I = 6 / (12 + BATTERY_R + wires * WIRE_R);
    expect(Math.abs(s.elements.get(bulb.id)!.I - I) / I).toBeLessThan(1e-6);
    // Tap the switch.
    const sw = d.parts.find((p) => p.kind === 'switch')!;
    const def = getDef('circuit')!;
    const mid = { x: (gpToPx(d, sw.a).x + gpToPx(d, sw.b).x) / 2, y: gpToPx(d, sw.a).y };
    const hit = def.hitTest!(t, mid)!;
    expect(hit.part).toBe(`part:${sw.id}`);
    def.onTap!(t, hit, lab);
    expect(sw.closed).toBe(false);
    expect(solutionOf(t)!.elements.get(bulb.id)!.I).toBe(0);
  });

  it('two bulbs in parallel: battery current = sum of bulb currents', () => {
    const lab = new Lab();
    const t = lab.add('circuit', { x: 800, y: 400 }, { preset: 'simple' });
    const d = t.data as BoardData;
    // Second bulb from (11,2) to (11,4), wired across the first (9,2)–(9,4).
    addPart(d, 'bulb', { x: 11, y: 2 }, { x: 11, y: 4 });
    addPart(d, 'wire', { x: 9, y: 2 }, { x: 11, y: 2 });
    addPart(d, 'wire', { x: 9, y: 4 }, { x: 11, y: 4 });
    const s = resolveBoard(t);
    const bulbs = d.parts.filter((p) => p.kind === 'bulb');
    const bat = d.parts.find((p) => p.kind === 'battery')!;
    const i1 = s.elements.get(bulbs[0].id)!.I;
    const i2 = s.elements.get(bulbs[1].id)!.I;
    expect(i1).toBeCloseTo(i2, 4);
    expect(s.elements.get(bat.id)!.I).toBeCloseTo(i1 + i2, 6);
    const lines = getDef('circuit')!.readout!(t, testRc());
    expect(lines[0]).toMatch(/Battery: 6 V, I = 1\.00 A/);
  });

  it('hits: grid point starts a wire; header moves the board; tidy removes stubs and duplicates', () => {
    const d = blank();
    addPart(d, 'resistor', { x: 2, y: 2 }, { x: 4, y: 2 });
    expect(boardHit(d, gpToPx(d, { x: 6, y: 3 }))).toEqual({ kind: 'point', gp: { x: 6, y: 3 } });
    expect(boardHit(d, gpToPx(d, { x: 2, y: 2 }))).toEqual({ kind: 'point', gp: { x: 2, y: 2 } });
    expect(boardHit(d, gpToPx(d, { x: 3, y: 2 }))?.kind).toBe('part');
    expect(boardHit(d, { x: 300, y: 80 })).toEqual({ kind: 'header' });
    expect(boardHit(d, { x: 2000, y: 90 })).toBeNull();
    addPart(d, 'wire', { x: 1, y: 1 }, { x: 1, y: 1 });
    addPart(d, 'wire', { x: 1, y: 1 }, { x: 3, y: 1 });
    addPart(d, 'wire', { x: 3, y: 1 }, { x: 1, y: 1 });
    tidyWires(d);
    expect(d.parts.filter((p) => p.kind === 'wire').length).toBe(1);
  });

  it('rotate keeps a part on the board; free slots fill; props follow the selection', () => {
    const d = blank();
    const r = addPart(d, 'resistor')!;
    expect(r.a).toEqual({ x: 1, y: 1 });
    rotatePart(d, r);
    expect(Math.abs(r.a.x - r.b.x)).toBe(0);
    expect(Math.abs(r.a.y - r.b.y)).toBe(2);
    expect(Math.min(r.a.y, r.b.y)).toBeGreaterThanOrEqual(0);
    const lab = new Lab();
    const t = lab.add('circuit', { x: 800, y: 400 }, {});
    const def = getDef('circuit')!;
    expect(def.propsFor!(t).some((p) => p.key === 'add.bulb')).toBe(true);
    def.setProp(t, 'add.battery', true, lab);
    expect(def.propsFor!(t).map((p) => p.key)).toContain('part.V');
    def.setProp(t, 'part.V', 12, lab);
    expect(def.getProp(t, 'part.V')).toBe(12);
    def.setProp(t, 'part.done', true, lab);
    expect(def.propsFor!(t).some((p) => p.key === 'add.bulb')).toBe(true);
  });

  it('blown bulbs: replace via props; the preset scene validates and serializes', () => {
    const lab = new Lab();
    const t = lab.add('circuit', { x: 800, y: 400 }, { preset: 'simple' });
    const d = t.data as BoardData;
    const def = getDef('circuit')!;
    d.sel = d.parts.find((p) => p.kind === 'battery')!.id;
    def.setProp(t, 'part.V', 24, lab);
    d.sel = d.parts.find((p) => p.kind === 'bulb')!.id;
    def.setProp(t, 'part.Pmax', 10, lab); // 24²/12 = 48 W > 10 W
    expect(d.parts.find((p) => p.kind === 'bulb')!.blown).toBe(true);
    expect(def.propsFor!(t).map((p) => p.key)).toContain('part.replace');
    def.setProp(t, 'part.Pmax', 60, lab);
    def.setProp(t, 'part.replace', true, lab);
    expect(d.parts.find((p) => p.kind === 'bulb')!.blown).toBe(false);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
    const scene = presetScene('circuit');
    expect(scene.things.some((x) => x.type === 'circuit')).toBe(true);
  });
});

describe('wiring rules', () => {
  it('a part dropped onto a wire is inserted in series; T-junctions connect', () => {
    const lab = new Lab();
    const t = lab.add('circuit', { x: 800, y: 400 }, { preset: 'simple' });
    const d = t.data as BoardData;
    const def = getDef('circuit')!;
    def.setProp(t, 'add.ammeter', true, lab);
    const am = d.parts.find((p) => p.kind === 'ammeter')!;
    // Move it onto the bottom wire (2,5)–(9,5) at (4,5)–(6,5) and let the board tidy up.
    am.a = { x: 4, y: 5 };
    am.b = { x: 6, y: 5 };
    def.onGrabEnd!(t, `part:${am.id}`, lab);
    const s = solutionOf(t)!;
    expect(Math.abs(s.elements.get(am.id)!.I)).toBeCloseTo(0.5, 4);
    // A wire from the middle of an existing wire (T-junction) connects there.
    const d2 = blank();
    addPart(d2, 'wire', { x: 0, y: 0 }, { x: 4, y: 0 });
    addPart(d2, 'wire', { x: 2, y: 0 }, { x: 2, y: 3 });
    tidyWires(d2);
    expect(d2.parts.filter((p) => p.kind === 'wire').length).toBe(3);
  });
});
