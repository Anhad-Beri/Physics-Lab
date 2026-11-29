import type { Vec } from '../core/types';
import { clamp, dist } from '../core/math';
import { STAGE_H, STAGE_W } from '../core/units';
import { CATEGORIES, allDefs, getDef, type MenuCategory } from '../equipment/registry';
import { DRAW_TOOLS } from '../drawing/tools';
import type { Interceptor } from '../input/interaction';
import type { GestureEvent } from '../input/types';

/** Spec 01 §8: pinned "Quick" items on the first ring. */
export const QUICK_ITEMS = ['ball', 'box', 'ramp', 'pendulum', 'spring', 'draw'] as const;
const PER_RING = 12;
const DWELL_MS = 900;

export type MenuEntryKind =
  'equip' | 'category' | 'tool' | 'back' | 'more' | 'experiment' | 'close' | 'empty';

export interface MenuEntry {
  id: string;
  kind: MenuEntryKind;
  icon: string;
  label: string;
  /** equipment type, category id, tool name or experiment id */
  ref?: string;
  x: number;
  y: number;
  r: number;
}

export type MenuPage = { kind: 'root' } | { kind: 'category'; cat: MenuCategory; page: number };

export interface Experiment {
  id: string;
  icon: string;
  label: string;
  /** Extra phrases the command parser accepts for this experiment. */
  names?: string[];
}

export interface MenuHost {
  /** Stage coords of a point → spawn the equipment there. */
  spawn(type: string, at: Vec): void;
  tool(name: string): void;
  experiment(id: string): void;
  experiments(): Experiment[];
  /** Non-mouse hands for dwell (cursor positions). */
  hands(): { id: string; at: Vec; source: string }[];
  now(): number;
}

/** Radial equip menu state + hit testing (spec 01 §8, 02 §4.3/§4.6). Drawn by `menuLayer`. */
export class RadialMenu implements Interceptor {
  readonly name = 'menu';
  open = false;
  x = STAGE_W / 2;
  y = STAGE_H / 2;
  page: MenuPage = { kind: 'root' };
  openedAt = 0;
  /** Hand whose hold opened the menu: releasing over an item chooses it. */
  dragHand: string | null = null;
  /** Keyboard focus index into entries(). */
  focus = -1;
  hover: string | null = null;
  private dwell = new Map<string, { id: string; t: number }>();
  /** Called when a hold opens the menu so the hand is captured (slide-release). */
  onHoldOpen: (hand: string) => void = () => {};
  /** Last choice (tests / telemetry). */
  lastChoice: MenuEntry | null = null;

  constructor(private host: MenuHost) {}

  // ───── open / close / navigate ─────

  show(at: Vec = { x: STAGE_W / 2, y: STAGE_H / 2 }, hand: string | null = null): void {
    const m = 240;
    this.x = clamp(at.x, m, STAGE_W - m);
    this.y = clamp(at.y, m - 20, STAGE_H - m + 20);
    this.page = { kind: 'root' };
    this.open = true;
    this.openedAt = this.host.now();
    this.dragHand = hand;
    this.focus = -1;
    this.dwell.clear();
  }

  close(): void {
    this.open = false;
    this.dragHand = null;
    this.hover = null;
    this.dwell.clear();
  }

  toggle(at?: Vec): void {
    if (this.open) this.close();
    else this.show(at);
  }

  private go(page: MenuPage): void {
    this.page = page;
    this.openedAt = this.host.now();
    this.dragHand = null;
    this.focus = -1;
    this.dwell.clear();
  }

  // ───── layout ─────

  entries(): MenuEntry[] {
    const out: MenuEntry[] = [
      { id: 'close', kind: 'close', icon: '✕', label: 'Close', x: this.x, y: this.y, r: 28 },
    ];
    const ring = (items: Omit<MenuEntry, 'x' | 'y' | 'r'>[], R: number, r: number, offset = 0) => {
      const n = items.length;
      items.forEach((it, i) => {
        const a = -Math.PI / 2 + offset + (i / n) * Math.PI * 2;
        out.push({ ...it, x: this.x + Math.cos(a) * R, y: this.y + Math.sin(a) * R, r });
      });
    };
    if (this.page.kind === 'root') {
      const quick = QUICK_ITEMS.map((t) => {
        if (t === 'draw')
          return { id: 'tool:draw', kind: 'tool' as const, icon: '✏️', label: 'Draw', ref: 'draw' };
        const d = getDef(t);
        return {
          id: `equip:${t}`,
          kind: 'equip' as const,
          icon: d?.icon ?? '?',
          label: d?.label ?? t,
          ref: t,
        };
      }).filter((e) => e.kind === 'tool' || getDef(e.ref));
      ring(quick, 100, 34);
      const cats = CATEGORIES.filter((c) => c.id === 'experiments' || this.itemsOf(c.id).length > 0).map(
        (c) => ({
          id: `cat:${c.id}`,
          kind: 'category' as const,
          icon: c.icon,
          label: c.label,
          ref: c.id,
        }),
      );
      ring(cats, 190, 36, Math.PI / cats.length);
      return out;
    }
    const all = this.itemsOf(this.page.cat);
    const pages = Math.max(1, Math.ceil(all.length / (PER_RING - 2)));
    const pageItems =
      pages > 1
        ? all.slice(this.page.page * (PER_RING - 2), (this.page.page + 1) * (PER_RING - 2))
        : all.slice(0, PER_RING - 1);
    const items: Omit<MenuEntry, 'x' | 'y' | 'r'>[] = [...pageItems];
    if (!items.length) items.push({ id: 'empty', kind: 'empty', icon: '…', label: 'Nothing here yet' });
    if (pages > 1)
      items.push({ id: 'more', kind: 'more', icon: '▶', label: `More (${this.page.page + 1}/${pages})` });
    items.push({ id: 'back', kind: 'back', icon: '↩️', label: 'Back' });
    ring(items, 150, 38);
    return out;
  }

  private itemsOf(cat: MenuCategory): Omit<MenuEntry, 'x' | 'y' | 'r'>[] {
    if (cat === 'draw')
      return DRAW_TOOLS.map((t) => ({
        id: `tool:${t.id}`,
        kind: 'tool',
        icon: t.icon,
        label: t.label,
        ref: t.id,
      }));
    if (cat === 'experiments')
      return this.host
        .experiments()
        .map((e) => ({ id: `exp:${e.id}`, kind: 'experiment', icon: e.icon, label: e.label, ref: e.id }));
    return allDefs()
      .filter((d) => d.category === cat && d.menu !== false)
      .map((d) => ({ id: `equip:${d.type}`, kind: 'equip', icon: d.icon, label: d.label, ref: d.type }));
  }

  /** Outer radius of the current layout (background disc). */
  get radius(): number {
    return this.page.kind === 'root' ? 240 : 200;
  }

  entryAt(p: Vec): MenuEntry | null {
    if (!this.open) return null;
    let best: MenuEntry | null = null;
    let bd = Infinity;
    for (const e of this.entries()) {
      const d = dist(p, e);
      if (d < e.r + 8 && d < bd) {
        best = e;
        bd = d;
      }
    }
    return best;
  }

  // ───── choosing ─────

  choose(e: MenuEntry): void {
    this.lastChoice = e;
    switch (e.kind) {
      case 'close':
        return this.close();
      case 'category':
        return this.go({ kind: 'category', cat: e.ref as MenuCategory, page: 0 });
      case 'back':
        return this.go({ kind: 'root' });
      case 'more':
        if (this.page.kind === 'category') {
          const n = Math.ceil(this.itemsOf(this.page.cat).length / (PER_RING - 2));
          this.go({ ...this.page, page: (this.page.page + 1) % n });
        }
        return;
      case 'empty':
        return;
      case 'equip': {
        const at = { x: this.x, y: this.y };
        this.close();
        this.host.spawn(e.ref!, at);
        return;
      }
      case 'tool':
        this.close();
        this.host.tool(e.ref!);
        return;
      case 'experiment':
        this.close();
        this.host.experiment(e.ref!);
        return;
    }
  }

  // ───── interceptor (pinch flow) ─────

  press(e: Extract<GestureEvent, { kind: 'press' }>): boolean {
    if (!this.open) return false;
    if (this.host.now() - this.openedAt < 120 && e.hand === this.dragHand) return true;
    const it = this.entryAt(e.at);
    if (it) this.choose(it);
    else if (dist(e.at, this) > this.radius) this.close();
    return true; // swallow presses while the menu is open
  }

  release(e: Extract<GestureEvent, { kind: 'release' }>): void {
    if (this.dragHand !== e.hand) return;
    this.dragHand = null;
    if (e.lost) return;
    const it = this.entryAt(e.at);
    // Slide-release: choose what's under the hand, unless released at the centre (keep open).
    if (it && it.kind !== 'close') this.choose(it);
  }

  hold(e: Extract<GestureEvent, { kind: 'hold' }>): boolean {
    if (this.open) return true;
    this.show(e.at, e.hand);
    this.onHoldOpen(e.hand);
    return true;
  }

  tap(): boolean {
    return this.open;
  }

  // ───── per-frame: hover + dwell ─────

  update(): void {
    if (!this.open) return;
    const now = this.host.now();
    const seen = new Set<string>();
    this.hover = null;
    for (const h of this.host.hands()) {
      const it = this.entryAt(h.at);
      if (it) this.hover = it.id;
      if (h.source === 'mouse' || h.id === this.dragHand || !it || it.kind === 'empty') {
        this.dwell.delete(h.id);
        continue;
      }
      seen.add(h.id);
      const d = this.dwell.get(h.id);
      if (!d || d.id !== it.id) this.dwell.set(h.id, { id: it.id, t: now });
      else if (now - d.t >= DWELL_MS) {
        this.dwell.delete(h.id);
        this.choose(it);
        return;
      }
    }
    for (const id of [...this.dwell.keys()]) if (!seen.has(id)) this.dwell.delete(id);
  }

  dwellProgress(hand: string): number {
    const d = this.dwell.get(hand);
    return d ? clamp((this.host.now() - d.t) / DWELL_MS, 0, 1) : 0;
  }

  // ───── keyboard ─────

  key(k: string): boolean {
    if (!this.open) return false;
    const items = this.entries().filter((e) => e.kind !== 'close');
    if (k === 'ArrowRight' || k === 'ArrowDown') this.focus = (this.focus + 1) % items.length;
    else if (k === 'ArrowLeft' || k === 'ArrowUp')
      this.focus = this.focus <= 0 ? items.length - 1 : this.focus - 1;
    else if (k === 'Enter' || k === ' ') {
      const it = items[this.focus];
      if (it) this.choose(it);
    } else if (k === 'Backspace') this.go({ kind: 'root' });
    else return false;
    return true;
  }

  focusedId(): string | null {
    if (this.focus < 0) return null;
    return this.entries().filter((e) => e.kind !== 'close')[this.focus]?.id ?? null;
  }
}
