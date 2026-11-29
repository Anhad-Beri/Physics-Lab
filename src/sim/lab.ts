import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, ThingId, Vec } from '../core/types';
import { EventBus } from '../core/events';
import { uid } from '../core/ids';
import { clamp, dist } from '../core/math';
import { GROUND_Y, STAGE_W, STEP_S } from '../core/units';
import { PhysicsWorld } from '../physics/world';
import { getDef, requireDef } from '../equipment/registry';
import { defaultHitTest, releaseThing, thingPosition, thingRadius } from '../equipment/base';

const LAYER_ORDER = { back: 0, static: 1, dynamic: 2, front: 3 } as const;

/**
 * Headless simulation core: the physics world plus the list of things. No DOM. Implements EquipCtx
 * so equipment can find other things. The app, the student page and the physics tests all use it.
 */
/** Per-thing teaching toggles kept in data across save/load (trail, strobe, vector overrides…). */
export const TEACH_FLAGS = ['trail', 'strobe'] as const;

export class Lab implements EquipCtx {
  readonly world: PhysicsWorld;
  readonly bus: EventBus;
  things: Thing[] = [];
  private idGen: (prefix?: string) => string;

  constructor(opts: { bus?: EventBus; g?: number; ids?: (prefix?: string) => string } = {}) {
    this.bus = opts.bus ?? new EventBus();
    this.world = new PhysicsWorld({ g: opts.g ?? 9.81, bus: this.bus });
    this.world.things = () => this.things;
    this.idGen = opts.ids ?? ((p = 'id') => uid(p));
  }

  get simTime(): number {
    return this.world.stepCount * STEP_S;
  }

  spawn(type: string, at: Vec, params?: Record<string, unknown>): Thing {
    return this.add(type, at, params);
  }

  newId(prefix = 'id'): string {
    return this.idGen(prefix);
  }

  getThing(id: ThingId): Thing | undefined {
    return this.things.find((t) => t.id === id);
  }

  allThings(): Thing[] {
    return this.things;
  }

  def(t: Thing): EquipmentDef {
    return requireDef(t.type);
  }

  /** Create a thing of a registered type at a stage position. */
  add(type: string, at: Vec, params?: Record<string, unknown>): Thing {
    const def = requireDef(type);
    const t = def.create(this, at, params);
    return this.addThing(t);
  }

  /** Called before add/remove/clear (undo snapshots, T027). */
  beforeMutate: ((label: string) => void) | null = null;

  addThing(t: Thing): Thing {
    this.beforeMutate?.(`add ${t.name}`);
    this.things.push(t);
    this.world.addThing(t);
    this.sortThings();
    this.bus.emit('thing:add', { id: t.id, type: t.type });
    return t;
  }

  remove(id: ThingId): Thing | undefined {
    const t = this.getThing(id);
    if (!t) return undefined;
    this.beforeMutate?.(`delete ${t.name}`);
    try {
      getDef(t.type)?.onRemove?.(t, this);
    } catch (e) {
      console.warn('[lab] onRemove failed', e);
    }
    this.world.removeThing(t);
    this.things = this.things.filter((x) => x !== t);
    this.bus.emit('thing:remove', { id: t.id, type: t.type });
    return t;
  }

  /**
   * Hide / show a thing (lesson steps). Hidden things leave the physics world (no collisions, no
   * forces) but stay in the scene, so they serialize and can be shown again.
   */
  setHidden(t: Thing, hidden: boolean): void {
    if (!!t.hidden === hidden) return;
    if (hidden) {
      this.world.removeThing(t);
      t.hidden = true;
    } else {
      delete t.hidden;
      this.world.addThing(t);
    }
    this.bus.emit('thing:change', { id: t.id, key: 'hidden' });
  }

  clear(): void {
    if (this.things.length) this.beforeMutate?.('clear');
    for (const t of [...this.things]) this.remove(t.id);
    this.world.clear();
    this.things = [];
  }

  private sortThings(): void {
    const rank = (t: Thing) => LAYER_ORDER[getDef(t.type)?.layer ?? 'dynamic'];
    this.things.sort((a, b) => rank(a) - rank(b));
  }

  /** Things whose custom step threw 3 times are disabled (never crash the frame loop). */
  private stepErrors = new Map<string, number>();
  disabled = new Set<string>();

  private runThing(t: Thing, phase: 'step' | 'postStep'): void {
    if (this.disabled.has(t.id) || t.hidden) return;
    const d = getDef(t.type);
    const fn = d?.[phase];
    if (!fn) return;
    try {
      fn.call(d, t, STEP_S, this);
    } catch (e) {
      const n = (this.stepErrors.get(t.id) ?? 0) + 1;
      this.stepErrors.set(t.id, n);
      if (n === 1) console.warn(`[lab] ${phase} ${t.type} failed`, e);
      if (n >= 3) {
        this.disabled.add(t.id);
        this.bus.emit('toast', { text: `⚠ ${t.name} stopped working and was paused`, kind: 'warn' });
      }
    }
  }

  /** One fixed step: equipment custom sims → physics → post steps. */
  step(): void {
    for (const t of this.things) this.runThing(t, 'step');
    this.world.step();
    for (const t of this.things) this.runThing(t, 'postStep');
  }

  steps(n: number): void {
    for (let i = 0; i < n; i++) this.step();
  }

  /** Topmost hit (dynamic things before static ones). */
  thingAt(p: Vec, filter?: (t: Thing) => boolean): Hit | null {
    for (let i = this.things.length - 1; i >= 0; i--) {
      const t = this.things[i];
      if (t.hidden || (filter && !filter(t))) continue;
      const d = getDef(t.type);
      const h = d?.hitTest ? d.hitTest(t, p) : defaultHitTest(t, p);
      if (h) return h;
    }
    return null;
  }

  position(t: Thing): Vec {
    return getDef(t.type)?.position?.(t) ?? thingPosition(t);
  }

  radius(t: Thing): number {
    return getDef(t.type)?.radius?.(t) ?? thingRadius(t);
  }

  /** Release frozen things (▶ Release): all, or just `only`. Returns how many were released. */
  release(only?: readonly ThingId[]): number {
    const ids: ThingId[] = [];
    const pick = only ? new Set(only) : null;
    for (const t of this.things) {
      if ((!t.frozen && !t.hover) || t.hidden || (pick && !pick.has(t.id))) continue;
      const d = getDef(t.type);
      if (d?.onRelease) d.onRelease(t, this);
      else releaseThing(t, this.world);
      ids.push(t.id);
    }
    this.bus.emit('release', { ids });
    return ids.length;
  }

  serializeThings(): SerializedThing[] {
    return this.things.map((t) => requireDef(t.type).serialize(t));
  }

  loadThings(list: SerializedThing[]): void {
    this.clear();
    for (const s of list) {
      const d = getDef(s.type);
      if (!d) {
        console.warn(`[lab] unknown type ${s.type} skipped`);
        continue;
      }
      try {
        const t = d.deserialize(this, s);
        // Teaching flags live in data but equipment create() only keeps its own params: carry them over.
        for (const k of TEACH_FLAGS) if (s.data[k] !== undefined) t.data[k] = s.data[k];
        this.addThing(t);
        // Loaded hidden: out of the physics world until a step shows it.
        if (t.hidden) this.world.removeThing(t);
      } catch (e) {
        console.warn(`[lab] failed to load ${s.type}`, e);
      }
    }
  }

  /** Nearest free spot near (x, y), same row first (prototype freeSpot). */
  freeSpot(x: number, y: number, r = 50): Vec {
    for (let row = 0; row < 4; row++) {
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const p = {
          x: clamp(x + dx * 2.2 * r, r, STAGE_W - r),
          y: Math.min(y + row * 2.4 * r, GROUND_Y - r),
        };
        const busy = this.things.some((t) => !t.hidden && dist(this.position(t), p) < this.radius(t) + r);
        if (!busy) return p;
      }
    }
    return { x, y };
  }
}
