/**
 * Circuit model (spec 01 §6). Two-terminal elements whose terminals are joined by wires or snapping.
 * Terminal ids are `${elementId}:a` / `${elementId}:b`; batteries: `a` = +, `b` = −.
 */
export type ElementKind = 'battery' | 'resistor' | 'bulb' | 'wire' | 'ammeter' | 'voltmeter' | 'switch';

export interface CircuitElement {
  id: string;
  kind: ElementKind;
  /** Resistance (Ω) for resistors and bulbs. */
  R?: number;
  /** EMF (V) for batteries. */
  V?: number;
  /** Switches. */
  closed?: boolean;
  /** Bulbs: power rating (W) and blown state. */
  Pmax?: number;
  blown?: boolean;
}

export interface Circuit {
  elements: CircuitElement[];
  /** Terminal pairs that touch (snapped terminals, or both ends of a junction). */
  joins: [string, string][];
}

export const WIRE_R = 1e-6;
export const VOLTMETER_R = 1e9;
export const BATTERY_R = 0.001;
/** A battery current above this is a short circuit (A). */
export const SHORT_A = 50;
/** Bulb brightness = P / BULB_FULL_W, clamped to 1. */
export const BULB_FULL_W = 8;

export const term = (id: string, end: 'a' | 'b') => `${id}:${end}`;

/** Union-find over terminal ids. */
export class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let r = x;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    // Path compression.
    while (x !== r) {
      const next = this.parent.get(x)!;
      this.parent.set(x, r);
      x = next;
    }
    return r;
  }
  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/** Resistance an element presents (Infinity = open: not in the matrix). Batteries are handled apart. */
export function resistanceOf(e: CircuitElement): number {
  switch (e.kind) {
    case 'wire':
    case 'ammeter':
      return WIRE_R;
    case 'voltmeter':
      return VOLTMETER_R;
    case 'switch':
      return e.closed ? WIRE_R : Infinity;
    case 'bulb':
      return e.blown ? Infinity : Math.max(WIRE_R, e.R ?? 4);
    case 'resistor':
      return Math.max(WIRE_R, e.R ?? 10);
    case 'battery':
      return BATTERY_R;
  }
}

/** Bulb brightness 0–1 from its power. */
export const brightness = (P: number) => Math.max(0, Math.min(1, P / BULB_FULL_W));
