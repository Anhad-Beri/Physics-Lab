import {
  BATTERY_R,
  SHORT_A,
  UnionFind,
  resistanceOf,
  term,
  type Circuit,
  type CircuitElement,
} from './model';

export interface ElementResult {
  /** Current from terminal a to terminal b through the element (A). Batteries: out of + (a). */
  I: number;
  /** Voltage V_a − V_b (V). */
  V: number;
  /** Power dissipated (W; batteries: delivered). */
  P: number;
  /** In a part with no source or a singular matrix: no current. */
  floating: boolean;
}

export interface CircuitSolution {
  /** Node voltage per terminal id (V). */
  terminalV: Map<string, number>;
  elements: Map<string, ElementResult>;
  /** Any battery current above 50 A. */
  short: boolean;
  /** Elements whose part could not be solved (singular). */
  singular: Set<string>;
}

/**
 * Solve A·x = b in place by Gaussian elimination with partial pivoting. Returns null when singular
 * (a pivot below `eps` relative to the matrix scale).
 */
export function gaussSolve(A: number[][], b: number[], eps = 1e-14): number[] | null {
  const n = b.length;
  let scale = 0;
  for (const row of A) for (const v of row) scale = Math.max(scale, Math.abs(v));
  if (n === 0) return [];
  if (scale === 0) return null;
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
    if (Math.abs(A[p][k]) <= eps * scale) return null;
    if (p !== k) {
      [A[p], A[k]] = [A[k], A[p]];
      [b[p], b[k]] = [b[k], b[p]];
    }
    for (let i = k + 1; i < n; i++) {
      const f = A[i][k] / A[k][k];
      if (f === 0) continue;
      for (let j = k; j < n; j++) A[i][j] -= f * A[k][j];
      b[i] -= f * b[k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j];
    x[i] = s / A[i][i];
  }
  return x.every(Number.isFinite) ? x : null;
}

interface Branch {
  el: CircuitElement;
  /** Node indices (a, b). Batteries: a = + terminal node, b = − terminal node. */
  na: number;
  nb: number;
  /** Conductance (resistive branches). */
  G: number;
}

/**
 * Modified Nodal Analysis (spec 01 §6). Nodes = union-find groups of joined terminals. Each connected
 * part is solved on its own with its own reference: the first battery's − terminal (or any node when
 * it has no battery, which then carries no current). Batteries are ideal sources V in series with
 * 0.001 Ω (an internal node). Singular parts are reported and carry zero current.
 */
export function solveCircuit(c: Circuit): CircuitSolution {
  const uf = new UnionFind();
  for (const e of c.elements) {
    uf.find(term(e.id, 'a'));
    uf.find(term(e.id, 'b'));
  }
  for (const [a, b] of c.joins) uf.union(a, b);

  // Node numbering.
  const nodeOf = new Map<string, number>();
  const node = (t: string) => {
    const r = uf.find(t);
    let n = nodeOf.get(r);
    if (n === undefined) {
      n = nodeOf.size;
      nodeOf.set(r, n);
    }
    return n;
  };
  const branches: Branch[] = [];
  const open: CircuitElement[] = [];
  for (const e of c.elements) {
    const na = node(term(e.id, 'a'));
    const nb = node(term(e.id, 'b'));
    const R = resistanceOf(e);
    if (!Number.isFinite(R)) {
      open.push(e);
      continue;
    }
    branches.push({ el: e, na, nb, G: 1 / R });
  }
  let nNodes = nodeOf.size;
  // Battery internal nodes: + terminal —[ideal V]— internal —[r]— ... we put the source between the
  // internal node and the − node, and r between the + node and the internal node.
  const internal = new Map<string, number>();
  for (const br of branches) if (br.el.kind === 'battery') internal.set(br.el.id, nNodes++);

  // Connected parts over the conducting graph.
  const adj: number[][] = Array.from({ length: nNodes }, () => []);
  const link = (a: number, b: number) => {
    adj[a].push(b);
    adj[b].push(a);
  };
  for (const br of branches) {
    if (br.el.kind === 'battery') {
      const ni = internal.get(br.el.id)!;
      link(br.na, ni);
      link(ni, br.nb);
    } else link(br.na, br.nb);
  }
  const part = new Array<number>(nNodes).fill(-1);
  let parts = 0;
  for (let s = 0; s < nNodes; s++) {
    if (part[s] >= 0) continue;
    const stack = [s];
    part[s] = parts;
    while (stack.length) {
      const u = stack.pop()!;
      for (const v of adj[u])
        if (part[v] < 0) {
          part[v] = parts;
          stack.push(v);
        }
    }
    parts++;
  }

  const volts = new Array<number>(nNodes).fill(0);
  const batteryI = new Map<string, number>();
  const singular = new Set<string>();
  const floatingParts = new Set<number>();

  for (let p = 0; p < parts; p++) {
    const pBranches = branches.filter((b) => part[b.na] === p);
    const sources = pBranches.filter((b) => b.el.kind === 'battery');
    if (!sources.length) {
      floatingParts.add(p);
      continue;
    }
    const ground = sources[0].nb;
    // Local unknowns: every node of the part except ground, then one current per source.
    const nodes = [...Array(nNodes).keys()].filter((n) => part[n] === p && n !== ground);
    const idx = new Map(nodes.map((n, i) => [n, i]));
    const N = nodes.length + sources.length;
    const A = Array.from({ length: N }, () => new Array<number>(N).fill(0));
    const rhs = new Array<number>(N).fill(0);
    const stampG = (a: number, b: number, G: number) => {
      const ia = idx.get(a);
      const ib = idx.get(b);
      if (ia !== undefined) A[ia][ia] += G;
      if (ib !== undefined) A[ib][ib] += G;
      if (ia !== undefined && ib !== undefined) {
        A[ia][ib] -= G;
        A[ib][ia] -= G;
      }
    };
    for (const br of pBranches) {
      if (br.el.kind === 'battery') stampG(br.na, internal.get(br.el.id)!, 1 / BATTERY_R);
      else stampG(br.na, br.nb, br.G);
    }
    sources.forEach((br, k) => {
      // Ideal source: V(internal) − V(−) = EMF; its current (internal → − inside the source, i.e. the
      // current delivered out of + into the circuit) is unknown k.
      const row = nodes.length + k;
      const ip = idx.get(internal.get(br.el.id)!);
      const im = idx.get(br.nb);
      if (ip !== undefined) {
        A[row][ip] += 1;
        A[ip][row] += 1;
      }
      if (im !== undefined) {
        A[row][im] -= 1;
        A[im][row] -= 1;
      }
      rhs[row] = br.el.V ?? 0;
    });
    const x = gaussSolve(A, rhs);
    if (!x) {
      for (const br of pBranches) singular.add(br.el.id);
      floatingParts.add(p);
      continue;
    }
    nodes.forEach((n, i) => (volts[n] = x[i]));
    // x[row] is the current flowing from the internal node into the source (KCL sign convention):
    // the current delivered by the battery out of + is −x[row].
    sources.forEach((br, k) => batteryI.set(br.el.id, -x[nodes.length + k]));
  }

  const elements = new Map<string, ElementResult>();
  const terminalV = new Map<string, number>();
  let short = false;
  for (const br of branches) {
    const floating = floatingParts.has(part[br.na]);
    const Va = floating ? 0 : volts[br.na];
    const Vb = floating ? 0 : volts[br.nb];
    let I: number;
    let P: number;
    if (br.el.kind === 'battery') {
      I = floating ? 0 : (batteryI.get(br.el.id) ?? 0);
      P = (Va - Vb) * I;
      if (Math.abs(I) > SHORT_A) short = true;
    } else {
      I = (Va - Vb) * br.G;
      P = (I * I) / br.G;
    }
    elements.set(br.el.id, { I, V: Va - Vb, P, floating });
    terminalV.set(term(br.el.id, 'a'), Va);
    terminalV.set(term(br.el.id, 'b'), Vb);
  }
  for (const e of open) {
    const pa = part[node(term(e.id, 'a'))];
    const pb = part[node(term(e.id, 'b'))];
    const Va = floatingParts.has(pa) ? 0 : volts[node(term(e.id, 'a'))];
    const Vb = floatingParts.has(pb) ? 0 : volts[node(term(e.id, 'b'))];
    elements.set(e.id, { I: 0, V: Va - Vb, P: 0, floating: false });
    terminalV.set(term(e.id, 'a'), Va);
    terminalV.set(term(e.id, 'b'), Vb);
  }
  return { terminalV, elements, short, singular };
}

/** Blow bulbs above their rating (they stay blown until replaced). Returns the ids that just blew. */
export function blowBulbs(c: Circuit, s: CircuitSolution): string[] {
  const out: string[] = [];
  for (const e of c.elements) {
    if (e.kind !== 'bulb' || e.blown) continue;
    const r = s.elements.get(e.id);
    if (r && r.P > (e.Pmax ?? 12)) {
      e.blown = true;
      out.push(e.id);
    }
  }
  return out;
}
