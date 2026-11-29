import Matter from 'matter-js';
import type { Thing, Vec } from '../../core/types';
import type { Lab } from '../../sim/lab';
import { getDef } from '../../equipment/registry';
import { mainBody, setFrozen } from '../../equipment/base';
import type { GestureEvent } from '../types';
import type { Tool } from '../interaction';
import { SPEED_CAP, STEP_MS } from '../../core/units';

const { Body, Constraint } = Matter;

type Mode = 'constraint' | 'static' | 'anchor' | 'thing' | 'pausedMove';

export interface Grab {
  hand: string;
  thing: Thing;
  mode: Mode;
  body?: Matter.Body;
  constraint?: Matter.Constraint;
  /** Offset from the cursor to the body/thing position. */
  off: Vec;
  part?: string;
  start: Vec;
  /** Recent cursor samples (ms, stage px) for the throw velocity. */
  samples?: { t: number; p: Vec }[];
  moved?: boolean;
}

export interface GrabHost {
  lab: Lab;
  isPaused(): boolean;
  select(id: string | null): void;
  /** Called when a grab begins/ends (history coalescing, events). */
  onGrabStart?(t: Thing): void;
  onGrabEnd?(t: Thing, moved: boolean): void;
}

/**
 * Grab tool (prototype port): constraint grab for dynamic bodies (throws on release), setPosition for
 * static/frozen bodies, constraint points for anchors; "hover" (equipped) things come alive on grab.
 */
export class GrabTool implements Tool {
  name = 'grab';
  grabs = new Map<string, Grab>();
  stiffness = 0.25;
  damping = 0.05;

  constructor(private host: GrabHost) {}

  press(e: Extract<GestureEvent, { kind: 'press' }>): boolean {
    const lab = this.host.lab;
    const hit = lab.thingAt(e.at, (t) => !t.locked);
    if (!hit) return false;
    const t = hit.thing;
    const def = getDef(t.type);
    if ([...this.grabs.values()].some((g) => g.thing === t && g.part === hit.part && g.mode !== 'constraint'))
      return false;
    let g: Grab;
    if (hit.part && def?.moveTo && !hit.body) {
      g = {
        hand: e.hand,
        thing: t,
        mode: hit.part === 'anchor' ? 'anchor' : 'thing',
        part: hit.part,
        off: offsetTo(e.at, def.partAt?.(t, hit.part) ?? lab.position(t), hit.part),
        start: { ...e.at },
      };
      def.onGrabStart?.(t, hit.part, e.at, lab);
    } else {
      if (t.hover) setFrozen(t, false, lab.world);
      const b = hit.body ?? mainBody(t);
      if (!b) {
        if (!def?.moveTo) return false;
        g = {
          hand: e.hand,
          thing: t,
          mode: 'thing',
          off: { x: e.at.x - lab.position(t).x, y: e.at.y - lab.position(t).y },
          start: { ...e.at },
        };
      } else if (b.isStatic) {
        g = {
          hand: e.hand,
          thing: t,
          mode: 'static',
          body: b,
          off: { x: e.at.x - b.position.x, y: e.at.y - b.position.y },
          start: { ...e.at },
        };
      } else if (this.host.isPaused()) {
        g = {
          hand: e.hand,
          thing: t,
          mode: 'pausedMove',
          body: b,
          off: { x: e.at.x - b.position.x, y: e.at.y - b.position.y },
          start: { ...e.at },
        };
      } else {
        const c = Constraint.create({
          pointA: { ...e.at },
          bodyB: b,
          pointB: { x: e.at.x - b.position.x, y: e.at.y - b.position.y },
          stiffness: this.stiffness,
          damping: this.damping,
          length: 0,
        });
        lab.world.addConstraint(c);
        g = {
          hand: e.hand,
          thing: t,
          mode: 'constraint',
          body: b,
          constraint: c,
          off: { x: 0, y: 0 },
          start: { ...e.at },
        };
      }
    }
    g.samples = [{ t: performance.now(), p: { ...e.at } }];
    g.moved = false;
    this.grabs.set(e.hand, g);
    this.host.onGrabStart?.(t);
    return true;
  }

  move(e: Extract<GestureEvent, { kind: 'move' }>): void {
    const g = this.grabs.get(e.hand);
    if (!g) return;
    const now = performance.now();
    const samples = (g.samples ??= []);
    samples.push({ t: now, p: { ...e.at } });
    while (samples.length > 2 && now - samples[0].t > 120) samples.shift();
    if (Math.hypot(e.at.x - g.start.x, e.at.y - g.start.y) > 2) g.moved = true;
    const p = { x: e.at.x - g.off.x, y: e.at.y - g.off.y };
    switch (g.mode) {
      case 'constraint':
        if (this.host.isPaused() && g.body) {
          // Paused: move directly so the teacher can reposition without time running.
          Body.setPosition(g.body, {
            x: e.at.x - (g.constraint!.pointB.x ?? 0),
            y: e.at.y - (g.constraint!.pointB.y ?? 0),
          });
          Body.setVelocity(g.body, { x: 0, y: 0 });
        }
        g.constraint!.pointA = { ...e.at };
        break;
      case 'static':
      case 'pausedMove': {
        const def = getDef(g.thing.type);
        if (def?.moveTo && g.thing.bodies.length === 1 && g.mode === 'static') def.moveTo(g.thing, p);
        else Body.setPosition(g.body!, p);
        if (g.mode === 'pausedMove') Body.setVelocity(g.body!, { x: 0, y: 0 });
        break;
      }
      case 'anchor':
      case 'thing':
        getDef(g.thing.type)?.moveTo?.(g.thing, p, g.part);
        break;
    }
    this.host.lab.bus.emit('thing:change', { id: g.thing.id });
  }

  release(e: Extract<GestureEvent, { kind: 'release' }>): void {
    const g = this.grabs.get(e.hand);
    if (!g) return;
    if (g.mode === 'constraint' && g.body && !this.host.isPaused()) this.throwFromCursor(g);
    this.end(g);
  }

  /**
   * Throw with the cursor's average velocity over the last ~100 ms. Cursor samples arrive in bursts
   * (camera frames, coalesced mouse events), so the body's last-step velocity alone is unreliable.
   */
  private throwFromCursor(g: Grab): void {
    const s = g.samples ?? [];
    if (s.length < 2) return;
    const a = s[0];
    const b = s[s.length - 1];
    const dt = b.t - a.t;
    if (dt < 30) return;
    const vx = ((b.p.x - a.p.x) / dt) * STEP_MS;
    const vy = ((b.p.y - a.p.y) / dt) * STEP_MS;
    const sp = Math.hypot(vx, vy);
    const k = sp > SPEED_CAP ? SPEED_CAP / sp : 1;
    Body.setVelocity(g.body!, { x: vx * k, y: vy * k });
  }

  cancel(hand: string): void {
    const g = this.grabs.get(hand);
    if (g) this.end(g);
  }

  private end(g: Grab): void {
    if (g.constraint) this.host.lab.world.removeConstraint(g.constraint);
    this.grabs.delete(g.hand);
    if (g.mode === 'thing' && g.part) getDef(g.thing.type)?.onGrabEnd?.(g.thing, g.part, this.host.lab);
    this.host.onGrabEnd?.(g.thing, !!g.moved);
  }

  tap(e: Extract<GestureEvent, { kind: 'tap' }>): void {
    const hit = this.host.lab.thingAt(e.at);
    if (hit) {
      const def = getDef(hit.thing.type);
      if (def?.onTap?.(hit.thing, hit, this.host.lab)) return;
    }
    this.host.select(hit ? hit.thing.id : null);
  }

  /** Is a thing currently held by any hand? */
  holding(t: Thing): boolean {
    return [...this.grabs.values()].some((g) => g.thing === t);
  }

  deactivate(): void {
    for (const g of [...this.grabs.values()]) this.end(g);
  }
}

function offsetTo(at: Vec, pos: Vec, part?: string): Vec {
  return part === 'anchor' ? { x: 0, y: 0 } : { x: at.x - pos.x, y: at.y - pos.y };
}
