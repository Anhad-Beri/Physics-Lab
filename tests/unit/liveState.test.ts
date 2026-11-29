import { describe, it, expect, afterEach } from 'vitest';
import {
  codeToHost,
  encodeBodies,
  hostToCode,
  liveUrl,
  LiveEncoder,
  parseHostMsg,
  parseLiveHash,
  parseStudentMsg,
  PoseInterpolator,
  FULL_EVERY_MS,
  type LiveCapture,
  type TickMsg,
} from '../../src/live/liveState';
import { LiveHost } from '../../src/live/liveHost';
import { LiveClient } from '../../src/live/liveClient';
import { bcTransport } from '../../src/live/peer';

const cap = (over: Partial<LiveCapture> = {}): LiveCapture => ({
  sceneKey: '1|',
  title: 'Falling',
  idx: 0,
  n: 2,
  scene: () => ({ id: 'sc', things: [] }),
  poses: new Map([
    ['a', [100, 200, 0]],
    ['b', [300, 400, 0.5]],
  ]),
  strokes: [],
  laser: [],
  caption: null,
  card: null,
  clock: [0, 1],
  ...over,
});

describe('live encoder (spec 08 §4)', () => {
  it('first tick is full + extras; then only moved things; extras only on change', () => {
    const e = new LiveEncoder();
    const m1 = e.next(cap(), 0);
    expect(m1.map((m) => m.t)).toEqual(['full', 'tick']);
    const t1 = m1[1] as TickMsg;
    expect(t1.p).toEqual([]); // the full already has the poses
    expect(t1.clock).toEqual([0, 1]);
    expect(t1.caption).toBeNull();
    const c2 = cap();
    c2.poses.set('a', [110, 200, 0]);
    const [t2] = e.next(c2, 67) as TickMsg[];
    expect(t2.t).toBe('tick');
    expect(t2.p).toEqual([['a', 110, 200, 0]]);
    expect(t2.clock).toBeUndefined();
    expect('caption' in t2).toBe(false);
    const [t3] = e.next({ ...c2, clock: [1, 0.25], caption: { text: 'Hi' } }, 133) as TickMsg[];
    expect(t3.p).toEqual([]);
    expect(t3.clock).toEqual([1, 0.25]);
    expect(t3.caption).toEqual({ text: 'Hi' });
  });

  it('a full scene on scene change, thing set change and every 5 s', () => {
    const e = new LiveEncoder();
    e.next(cap(), 0);
    expect(e.next(cap(), 100)[0].t).toBe('tick');
    expect(e.next(cap({ sceneKey: '2|' }), 200)[0].t).toBe('full');
    const more = cap({ sceneKey: '2|' });
    more.poses.set('c', [1, 2, 3]);
    expect(e.next(more, 300)[0].t).toBe('full');
    expect(e.next(more, 400)[0].t).toBe('tick');
    expect(e.next(more, 300 + FULL_EVERY_MS)[0].t).toBe('full');
  });

  it('stroke deltas and laser on/off', () => {
    const e = new LiveEncoder();
    e.next(cap({ strokes: [{ id: 's1' }] }), 0);
    const [t] = e.next(cap({ strokes: [{ id: 's1' }, { id: 's2', points: [] }] }), 67) as TickMsg[];
    expect(t.strokes).toEqual({ add: [{ id: 's2', points: [] }], del: [] });
    const [t2] = e.next(cap({ strokes: [{ id: 's2' }] }), 133) as TickMsg[];
    expect(t2.strokes).toEqual({ add: [], del: ['s1'] });
    const laser = [{ hand: 'mouse', pts: [[1, 2, 1]] as [number, number, number][] }];
    expect((e.next(cap({ strokes: [{ id: 's2' }], laser }), 200)[0] as TickMsg).laser).toEqual(laser);
    expect((e.next(cap({ strokes: [{ id: 's2' }] }), 267)[0] as TickMsg).laser).toEqual([]);
    expect('laser' in e.next(cap({ strokes: [{ id: 's2' }] }), 333)[0]).toBe(false);
  });

  it('a tick for 40 moving things stays well under the 50 KB/s budget at 15 Hz', () => {
    const e = new LiveEncoder();
    const poses = new Map<string, number[]>();
    for (let i = 0; i < 40; i++) poses.set(`thing-${i}`, [0, 0, 0]);
    e.next(cap({ poses }), 0);
    const moved = new Map([...poses].map(([k]) => [k, [Math.random() * 1600, Math.random() * 900, 1.234]]));
    const bytes = JSON.stringify(e.next(cap({ poses: moved }), 67)).length;
    expect(bytes * 15).toBeLessThan(50_000);
    expect(encodeBodies([{ position: { x: 1.2345, y: 9.87 }, angle: 0.123456 }])).toEqual([1.2, 9.9, 0.123]);
  });
});

describe('pose interpolation', () => {
  it('lerps between ticks, turns the short way, holds at the ends, and estimates velocity', () => {
    const ip = new PoseInterpolator();
    ip.seed(1000, new Map([['a', [0, 0, 3.1]]]), 5000);
    ip.push(1100, [['a', 100, 50, -3.1]], 5100);
    const mid = ip.sample(1050).get('a')!;
    expect(mid.v[0]).toBeCloseTo(50);
    expect(mid.v[1]).toBeCloseTo(25);
    // 3.1 → -3.1 is a small turn through ±π, not a full spin back.
    expect(Math.abs(mid.v[2])).toBeGreaterThan(3.1);
    // 100 px in 100 ms = 6 steps → ≈ 16.7 px/step.
    expect(mid.vel[0]).toBeCloseTo(100 / 6, 1);
    expect(ip.sample(900).get('a')!.v[0]).toBe(0);
    expect(ip.sample(2000).get('a')!.v[0]).toBe(100);
    expect(ip.sample(2000).get('a')!.vel[0]).toBe(0);
    // Render time follows the host clock, ≈ 140 ms behind.
    expect(ip.renderTime(5200)).toBe(1200 - 140);
  });

  it('delta rows merge into the last snapshot (unchanged things keep their pose)', () => {
    const ip = new PoseInterpolator();
    ip.seed(
      0,
      new Map([
        ['a', [1, 1, 0]],
        ['b', [5, 5, 0]],
      ]),
      0,
    );
    ip.push(67, [['a', 2, 2, 0]], 67);
    expect(ip.sample(67).get('b')!.v).toEqual([5, 5, 0]);
    expect(ip.sample(67).get('a')!.v).toEqual([2, 2, 0]);
  });
});

describe('protocol + links', () => {
  it('validates messages and builds join links / codes', () => {
    expect(parseHostMsg({ t: 'tick', s: 1, p: [['a', 1, 2, 3]] })).not.toBeNull();
    expect(parseHostMsg({ t: 'tick', s: 1, p: [[1, 2]] })).toBeNull();
    expect(parseHostMsg({ t: 'nope' })).toBeNull();
    expect(parseStudentMsg({ t: 'vote', card: 'c1', option: 2 })).toEqual({
      t: 'vote',
      card: 'c1',
      option: 2,
    });
    expect(parseStudentMsg({ t: 'vote', card: 'c1', option: 9 })).toBeNull();
    expect(parseStudentMsg({ t: 'cmd', name: 'reset' })).toBeNull();
    const url = liveUrl('https://x.test/app/index.html', codeToHost('k7q2mx'), 'bc');
    expect(url).toBe('https://x.test/app/student.html#live=livelab-live-K7Q2MX&t=bc');
    expect(parseLiveHash(new URL(url).hash)).toEqual({ host: 'livelab-live-K7Q2MX', transport: 'bc' });
    expect(hostToCode('livelab-live-K7Q2MX')).toBe('K7Q2MX');
    expect(parseLiveHash('#lesson=abc')).toBeNull();
  });
});

describe('live host ↔ client over a transport', () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    while (cleanup.length) cleanup.pop()!();
  });
  const until = async (f: () => boolean, ms = 3000) => {
    const t0 = Date.now();
    while (!f()) {
      if (Date.now() - t0 > ms) throw new Error('timeout');
      await new Promise((r) => setTimeout(r, 10));
    }
  };

  it('students are counted on hello, get broadcasts, and their votes reach the host', async () => {
    let id: string | null = null;
    let count = 0;
    let joins = 0;
    const votes: [string, number][] = [];
    const left: string[] = [];
    const host = new LiveHost({
      transport: bcTransport,
      id: codeToHost(Math.random().toString(36).slice(2, 8)),
      onReady: (i) => (id = i),
      onCount: (n) => (count = n),
      onError: () => undefined,
      onJoin: () => joins++,
      onMessage: (who, m) => m.t === 'vote' && votes.push([who, m.option]),
      onLeave: (who) => left.push(who),
    });
    cleanup.push(() => host.destroy());
    await until(() => id !== null);
    const got: string[] = [];
    const a = new LiveClient(bcTransport, id!);
    const b = new LiveClient(bcTransport, id!);
    a.onMsg = (m) => got.push(m.t);
    cleanup.push(
      () => a.stop(),
      () => b.stop(),
    );
    a.start();
    b.start();
    await until(() => count === 2 && joins === 2);
    host.broadcast({ t: 'tick', s: 1, p: [['x', 1, 2, 0]] });
    await until(() => got.includes('tick'));
    expect(a.status).toBe('live');
    expect(a.send({ t: 'vote', card: 'c1', option: 1 })).toBe(true);
    await until(() => votes.length === 1);
    b.stop();
    await until(() => count === 1);
    expect(left).toHaveLength(1);
  });
});
