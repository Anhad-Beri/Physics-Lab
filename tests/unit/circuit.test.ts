import { describe, it, expect } from 'vitest';
import { blowBulbs, gaussSolve, solveCircuit } from '../../src/circuit/mna';
import {
  BATTERY_R,
  UnionFind,
  WIRE_R,
  brightness,
  term,
  type Circuit,
  type CircuitElement,
} from '../../src/circuit/model';

const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

/** Build a circuit from elements and "a-b" join strings like 'bat:a=r1:a'. */
function circuit(elements: CircuitElement[], ...joins: string[]): Circuit {
  return {
    elements,
    joins: joins.map((j) => j.split('=') as [string, string]),
  };
}

describe('linear solver', () => {
  it('solves with partial pivoting; reports singular', () => {
    const x = gaussSolve(
      [
        [0, 2, 1],
        [1, 1, 1],
        [2, 1, 0],
      ],
      [5, 4, 4],
    )!;
    expect(x[0]).toBeCloseTo(1, 12);
    expect(x[1]).toBeCloseTo(2, 12);
    expect(x[2]).toBeCloseTo(1, 12);
    expect(
      gaussSolve(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });

  it('union-find groups terminals', () => {
    const u = new UnionFind();
    u.union('a', 'b');
    u.union('c', 'd');
    u.union('b', 'd');
    expect(u.find('a')).toBe(u.find('c'));
    expect(u.find('e')).not.toBe(u.find('a'));
  });
});

describe('MNA circuit solver (spec 01 §6)', () => {
  it('series: 9 V, 2 Ω + 4 Ω, with wires (1e-6)', () => {
    const c = circuit(
      [
        { id: 'bat', kind: 'battery', V: 9 },
        { id: 'r1', kind: 'resistor', R: 2 },
        { id: 'r2', kind: 'resistor', R: 4 },
        { id: 'w1', kind: 'wire' },
        { id: 'w2', kind: 'wire' },
      ],
      'bat:a=w1:a',
      'w1:b=r1:a',
      'r1:b=r2:a',
      'r2:b=w2:a',
      'w2:b=bat:b',
    );
    const s = solveCircuit(c);
    const I = 9 / (2 + 4 + BATTERY_R + 2 * WIRE_R);
    expect(rel(s.elements.get('r1')!.I, I)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('bat')!.I, I)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r2')!.V, 4 * I)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r1')!.P, I * I * 2)).toBeLessThan(1e-6);
    expect(s.short).toBe(false);
  });

  it('parallel: 6 V across 3 Ω ∥ 6 Ω; ammeter and voltmeter read', () => {
    const c = circuit(
      [
        { id: 'bat', kind: 'battery', V: 6 },
        { id: 'A', kind: 'ammeter' },
        { id: 'r1', kind: 'resistor', R: 3 },
        { id: 'r2', kind: 'resistor', R: 6 },
        { id: 'vm', kind: 'voltmeter' },
      ],
      'bat:a=A:a',
      'A:b=r1:a',
      'A:b=r2:a',
      'r1:b=bat:b',
      'r2:b=bat:b',
      'vm:a=r2:a',
      'vm:b=r2:b',
    );
    const s = solveCircuit(c);
    const Rp = 1 / (1 / 3 + 1 / 6 + 1 / 1e9);
    const I = 6 / (Rp + BATTERY_R + WIRE_R);
    expect(rel(s.elements.get('A')!.I, I)).toBeLessThan(1e-6);
    const Vp = I * Rp;
    expect(rel(s.elements.get('vm')!.V, Vp)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r1')!.I, Vp / 3)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r2')!.I, Vp / 6)).toBeLessThan(1e-6);
  });

  it('unbalanced Wheatstone bridge vs mesh analysis (independent hand formulation)', () => {
    // 10 V; top-left R1 = 1, bottom-left R2 = 2, top-right R3 = 3, bottom-right R4 = 4, bridge R5 = 5.
    const [R1, R2, R3, R4, R5, E] = [1, 2, 3, 4, 5, 10];
    const c = circuit(
      [
        { id: 'bat', kind: 'battery', V: E },
        { id: 'r1', kind: 'resistor', R: R1 },
        { id: 'r2', kind: 'resistor', R: R2 },
        { id: 'r3', kind: 'resistor', R: R3 },
        { id: 'r4', kind: 'resistor', R: R4 },
        { id: 'r5', kind: 'resistor', R: R5 },
      ],
      // Top node T = bat+, r1:a, r3:a. Left mid L = r1:b, r2:a, r5:a. Right mid M = r3:b, r4:a, r5:b.
      'bat:a=r1:a',
      'bat:a=r3:a',
      'r1:b=r2:a',
      'r1:b=r5:a',
      'r3:b=r4:a',
      'r3:b=r5:b',
      'r2:b=bat:b',
      'r4:b=bat:b',
    );
    const s = solveCircuit(c);
    // Mesh currents: i1 (battery → R1 → R2), i2 (R1 → R5 → R3 loop), i3 (R5 → R4 → R2 loop).
    // Loop equations with the battery's internal r:
    //  (r + R1 + R2) i1 − R1 i2 − R2 i3 = E   [outer-left loop through R1, R2]
    //  −R1 i1 + (R1 + R3 + R5) i2 − R5 i3 = 0 [top loop R1, R5, R3]
    //  −R2 i1 − R5 i2 + (R2 + R5 + R4) i3 = 0 [bottom loop R2, R4, R5]
    const r = BATTERY_R;
    const M = [
      [r + R1 + R2, -R1, -R2],
      [-R1, R1 + R3 + R5, -R5],
      [-R2, -R5, R2 + R5 + R4],
    ];
    const det3 = (m: number[][]) =>
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det3(M);
    const rhs = [E, 0, 0];
    const cramer = (k: number) => det3(M.map((row, i) => row.map((v, j) => (j === k ? rhs[i] : v)))) / D;
    const [i1, i2, i3] = [cramer(0), cramer(1), cramer(2)];
    expect(rel(s.elements.get('bat')!.I, i1)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r1')!.I, i1 - i2)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r3')!.I, i2)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r5')!.I, i3 - i2)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r4')!.I, i3)).toBeLessThan(1e-6);
    expect(rel(s.elements.get('r2')!.I, i1 - i3)).toBeLessThan(1e-6);
  });

  it('balanced bridge: no current through the middle', () => {
    const c = circuit(
      [
        { id: 'bat', kind: 'battery', V: 12 },
        { id: 'r1', kind: 'resistor', R: 10 },
        { id: 'r2', kind: 'resistor', R: 20 },
        { id: 'r3', kind: 'resistor', R: 5 },
        { id: 'r4', kind: 'resistor', R: 10 },
        { id: 'g', kind: 'ammeter' },
      ],
      'bat:a=r1:a',
      'bat:a=r3:a',
      'r1:b=r2:a',
      'r1:b=g:a',
      'r3:b=r4:a',
      'r3:b=g:b',
      'r2:b=bat:b',
      'r4:b=bat:b',
    );
    expect(Math.abs(solveCircuit(c).elements.get('g')!.I)).toBeLessThan(1e-6);
  });

  it('short circuit: a wire across the battery → badge; floating parts carry no current', () => {
    const c = circuit(
      [
        { id: 'bat', kind: 'battery', V: 9 },
        { id: 'w', kind: 'wire' },
        { id: 'lonely', kind: 'resistor', R: 5 },
      ],
      'bat:a=w:a',
      'w:b=bat:b',
    );
    const s = solveCircuit(c);
    expect(s.short).toBe(true);
    expect(rel(s.elements.get('bat')!.I, 9 / (BATTERY_R + WIRE_R))).toBeLessThan(1e-6);
    expect(s.elements.get('lonely')).toMatchObject({ I: 0, floating: true });
  });

  it('open switch breaks the loop; closing it restores current', () => {
    const els: CircuitElement[] = [
      { id: 'bat', kind: 'battery', V: 3 },
      { id: 's', kind: 'switch', closed: false },
      { id: 'b', kind: 'bulb', R: 3, Pmax: 12 },
    ];
    const c = circuit(els, 'bat:a=s:a', 's:b=b:a', 'b:b=bat:b');
    expect(solveCircuit(c).elements.get('b')!.I).toBe(0);
    els[1].closed = true;
    const s = solveCircuit(c);
    expect(rel(s.elements.get('b')!.I, 3 / (3 + BATTERY_R + WIRE_R))).toBeLessThan(1e-6);
    expect(brightness(s.elements.get('b')!.P)).toBeCloseTo(3 / 8, 3);
  });

  it('bulbs blow above P_max and then act as open', () => {
    const els: CircuitElement[] = [
      { id: 'bat', kind: 'battery', V: 12 },
      { id: 'b', kind: 'bulb', R: 4, Pmax: 10 },
    ];
    const c = circuit(els, 'bat:a=b:a', 'b:b=bat:b');
    const s = solveCircuit(c);
    expect(blowBulbs(c, s)).toEqual(['b']);
    expect(solveCircuit(c).elements.get('b')!.I).toBe(0);
  });

  it('two batteries in series add; reversed they cancel', () => {
    const els: CircuitElement[] = [
      { id: 'b1', kind: 'battery', V: 1.5 },
      { id: 'b2', kind: 'battery', V: 1.5 },
      { id: 'r', kind: 'resistor', R: 10 },
    ];
    const s = solveCircuit(circuit(els, 'b1:a=b2:b', 'b2:a=r:a', 'r:b=b1:b'));
    expect(rel(s.elements.get('r')!.I, 3 / (10 + 2 * BATTERY_R))).toBeLessThan(1e-6);
    const t = solveCircuit(circuit(els, 'b1:a=b2:a', 'b2:b=r:a', 'r:b=b1:b'));
    expect(Math.abs(t.elements.get('r')!.I)).toBeLessThan(1e-9);
  });

  it('terminal voltages: + terminal is above −', () => {
    const c = circuit(
      [
        { id: 'bat', kind: 'battery', V: 5 },
        { id: 'r', kind: 'resistor', R: 5 },
      ],
      'bat:a=r:a',
      'r:b=bat:b',
    );
    const s = solveCircuit(c);
    expect(s.terminalV.get(term('bat', 'a'))! - s.terminalV.get(term('bat', 'b'))!).toBeCloseTo(5, 2);
  });
});
