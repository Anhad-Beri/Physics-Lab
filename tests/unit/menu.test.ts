import { describe, it, expect, beforeEach } from 'vitest';
import '../../src/equipment';
import { RadialMenu, QUICK_ITEMS, type MenuHost } from '../../src/app/menu';

let now = 0;
let spawned: { type: string; at: { x: number; y: number } }[] = [];
let tools: string[] = [];
let hands: { id: string; at: { x: number; y: number }; source: string }[] = [];
const host: MenuHost = {
  spawn: (type, at) => spawned.push({ type, at }),
  tool: (t) => tools.push(t),
  experiment: () => {},
  experiments: () => [],
  hands: () => hands,
  now: () => now,
};

beforeEach(() => {
  now = 1000;
  spawned = [];
  tools = [];
  hands = [];
});

const ev = (kind: string, at: { x: number; y: number }, hand = 'h') =>
  ({ kind, hand, at, source: 'fake' }) as never;

describe('RadialMenu', () => {
  it('root shows quick items and categories, ≤ 12 per ring', () => {
    const m = new RadialMenu(host);
    m.show({ x: 800, y: 450 });
    const e = m.entries();
    const quick = e.filter((x) => x.id.startsWith('equip:') || x.id.startsWith('tool:'));
    expect(quick.map((x) => x.ref)).toEqual([...QUICK_ITEMS]);
    const cats = e.filter((x) => x.kind === 'category');
    expect(cats.length).toBeGreaterThan(2);
    expect(cats.length).toBeLessThanOrEqual(12);
    expect(cats.some((c) => c.ref === 'experiments')).toBe(true);
  });

  it('hold opens, slide-release over an item chooses it', () => {
    const m = new RadialMenu(host);
    let captured = '';
    m.onHoldOpen = (h) => (captured = h);
    expect(m.hold(ev('hold', { x: 800, y: 450 }))).toBe(true);
    expect(m.open).toBe(true);
    expect(captured).toBe('h');
    const box = m.entries().find((x) => x.ref === 'box')!;
    m.release(ev('release', box));
    expect(spawned).toEqual([{ type: 'box', at: { x: m.x, y: m.y } }]);
    expect(m.open).toBe(false);
  });

  it('releasing at the centre keeps it open; pinching ✕ closes', () => {
    const m = new RadialMenu(host);
    m.hold(ev('hold', { x: 800, y: 450 }));
    m.release(ev('release', { x: m.x, y: m.y }));
    expect(m.open).toBe(true);
    now += 500;
    m.press(ev('press', { x: m.x, y: m.y }));
    expect(m.open).toBe(false);
  });

  it('category → items ring → back; pinch an item', () => {
    const m = new RadialMenu(host);
    m.show({ x: 800, y: 450 });
    m.choose(m.entries().find((x) => x.ref === 'mechanics')!);
    expect(m.page).toEqual({ kind: 'category', cat: 'mechanics', page: 0 });
    const items = m.entries().filter((x) => x.kind === 'equip');
    expect(items.length).toBeGreaterThan(0);
    expect(m.entries().some((x) => x.kind === 'back')).toBe(true);
    now += 500;
    m.press(ev('press', items[0]));
    expect(spawned[0].type).toBe(items[0].ref);
  });

  it('dwell 900 ms on an item chooses it (hands only)', () => {
    const m = new RadialMenu(host);
    m.show({ x: 800, y: 450 });
    const ball = m.entries().find((x) => x.ref === 'ball')!;
    hands = [{ id: 'cam0', at: ball, source: 'camera' }];
    m.update();
    now += 500;
    m.update();
    expect(m.dwellProgress('cam0')).toBeCloseTo(500 / 900, 2);
    now += 450;
    m.update();
    expect(spawned.map((s) => s.type)).toEqual(['ball']);
    // The mouse never dwells.
    m.show({ x: 800, y: 450 });
    hands = [{ id: 'mouse', at: ball, source: 'mouse' }];
    m.update();
    now += 2000;
    m.update();
    expect(spawned.length).toBe(1);
  });

  it('draw quick item switches tool; keyboard navigation chooses', () => {
    const m = new RadialMenu(host);
    m.show();
    m.choose(m.entries().find((x) => x.id === 'tool:draw')!);
    expect(tools).toEqual(['draw']);
    m.show();
    m.key('ArrowRight');
    m.key('ArrowRight');
    m.key('Enter');
    expect(spawned[0].type).toBe('box');
  });

  it('empty experiments ring shows a placeholder and back', () => {
    const m = new RadialMenu(host);
    m.show();
    m.choose(m.entries().find((x) => x.ref === 'experiments')!);
    const kinds = m.entries().map((x) => x.kind);
    expect(kinds).toContain('empty');
    expect(kinds).toContain('back');
  });
});
