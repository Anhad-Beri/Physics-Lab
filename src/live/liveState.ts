import { z } from 'zod';

/**
 * Live class wire format (spec 08 §4). Host → students at 15 Hz: compact poses (only things that
 * moved), stroke deltas, laser, caption, card and clock (only when they change); a full scene on join,
 * on scene change, when things are added/removed and every 5 s. Students → host: hello, votes.
 */
export const LIVE_HZ = 15;
export const FULL_EVERY_MS = 5000;
export const MAX_STUDENTS = 40;
/** Students render this far behind the host clock, so there are two ticks to interpolate between. */
export const INTERP_DELAY_MS = 140;

/** [id, x0, y0, a0, x1, y1, a1, …]: every body of a thing, x/y to 0.1 px, angle to 0.001 rad. */
export type PoseRow = [string, ...number[]];
export type Poses = Map<string, number[]>;

export interface CardWire {
  phase: string;
  card: { id: string; question: string; options: string[]; answer?: number } | null;
  votes: number[] | null;
}
export interface LaserWire {
  hand: string;
  /** [x, y, alpha] */
  pts: [number, number, number][];
}
export interface StrokeWire {
  id: string;
  [k: string]: unknown;
}

export interface FullMsg {
  t: 'full';
  s: number;
  title: string;
  idx: number;
  n: number;
  scene: unknown;
}
export interface TickMsg {
  t: 'tick';
  s: number;
  p: PoseRow[];
  strokes?: { add: StrokeWire[]; del: string[] };
  laser?: LaserWire[];
  caption?: unknown;
  card?: CardWire | null;
  clock?: [paused: 0 | 1, timeScale: number];
}
export interface CountMsg {
  t: 'count';
  n: number;
}
export type HostMsg = FullMsg | TickMsg | CountMsg;

const Num = z.number().finite();
export const HostMsgSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('full'), s: Num, title: z.string(), idx: Num, n: Num, scene: z.unknown() }),
  z.object({
    t: z.literal('tick'),
    s: Num,
    p: z.array(z.tuple([z.string()]).rest(Num)),
    strokes: z
      .object({ add: z.array(z.object({ id: z.string() }).passthrough()), del: z.array(z.string()) })
      .optional(),
    laser: z.array(z.object({ hand: z.string(), pts: z.array(z.tuple([Num, Num, Num])) })).optional(),
    caption: z.unknown().optional(),
    card: z
      .object({
        phase: z.string(),
        card: z
          .object({
            id: z.string(),
            question: z.string(),
            options: z.array(z.string()),
            answer: z.number().optional(),
          })
          .passthrough()
          .nullable(),
        votes: z.array(Num).nullable(),
      })
      .nullable()
      .optional(),
    clock: z.tuple([z.union([z.literal(0), z.literal(1)]), Num]).optional(),
  }),
  z.object({ t: z.literal('count'), n: Num }),
]);
export const StudentMsgSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello') }),
  z.object({ t: z.literal('vote'), card: z.string().max(64), option: z.number().int().min(0).max(3) }),
]);
export type StudentMsg = z.infer<typeof StudentMsgSchema>;

export function parseHostMsg(raw: unknown): HostMsg | null {
  const r = HostMsgSchema.safeParse(raw);
  return r.success ? (r.data as HostMsg) : null;
}
export function parseStudentMsg(raw: unknown): StudentMsg | null {
  const r = StudentMsgSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/** What the host captures each tick (pure data, so the encoder is testable without an app). */
export interface LiveCapture {
  /** Changes when the scene is replaced (scene:load). */
  sceneKey: string;
  title: string;
  idx: number;
  n: number;
  scene: () => unknown;
  poses: Poses;
  strokes: StrokeWire[];
  laser: LaserWire[];
  caption: unknown;
  card: CardWire | null;
  clock: [0 | 1, number];
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Body poses → wire numbers. */
export function encodeBodies(
  bodies: readonly { position: { x: number; y: number }; angle: number }[],
): number[] {
  const out: number[] = [];
  for (const b of bodies) out.push(r1(b.position.x), r1(b.position.y), r3(b.angle));
  return out;
}

const same = (a: readonly number[] | undefined, b: readonly number[]) =>
  !!a && a.length === b.length && a.every((v, i) => v === b[i]);

/** Host-side encoder: turns captures into full / delta messages (one shared stream for all students). */
export class LiveEncoder {
  private sent: Poses = new Map();
  private strokeIds = new Set<string>();
  private sceneKey = '';
  private ids = '';
  private lastFull = -Infinity;
  private caption = 'null';
  private card = 'null';
  private clock = '';
  private laserOn = false;

  full(c: LiveCapture, now: number): FullMsg {
    this.sent = new Map([...c.poses].map(([k, v]) => [k, [...v]]));
    this.strokeIds = new Set(c.strokes.map((s) => s.id));
    this.sceneKey = c.sceneKey;
    this.ids = [...c.poses.keys()].sort().join('|');
    this.lastFull = now;
    // The next tick re-sends caption / card / clock so a joiner gets them.
    this.caption = this.card = this.clock = '';
    return { t: 'full', s: now, title: c.title, idx: c.idx, n: c.n, scene: c.scene() };
  }

  /** The message(s) for this tick: a full scene when needed, then the delta tick. */
  next(c: LiveCapture, now: number): HostMsg[] {
    const out: HostMsg[] = [];
    const ids = [...c.poses.keys()].sort().join('|');
    if (c.sceneKey !== this.sceneKey || ids !== this.ids || now - this.lastFull >= FULL_EVERY_MS)
      out.push(this.full(c, now));
    const tick: TickMsg = { t: 'tick', s: now, p: [] };
    for (const [id, v] of c.poses)
      if (!same(this.sent.get(id), v)) {
        tick.p.push([id, ...v]);
        this.sent.set(id, [...v]);
      }
    const now_ids = new Set(c.strokes.map((s) => s.id));
    const add = c.strokes.filter((s) => !this.strokeIds.has(s.id));
    const del = [...this.strokeIds].filter((id) => !now_ids.has(id));
    if (add.length || del.length) tick.strokes = { add, del };
    this.strokeIds = now_ids;
    if (c.laser.length || this.laserOn) tick.laser = c.laser;
    this.laserOn = c.laser.length > 0;
    const cap = JSON.stringify(c.caption ?? null);
    if (cap !== this.caption) tick.caption = c.caption ?? null;
    this.caption = cap;
    const card = JSON.stringify(c.card);
    if (card !== this.card) tick.card = c.card;
    this.card = card;
    const clock = c.clock.join(',');
    if (clock !== this.clock) tick.clock = c.clock;
    this.clock = clock;
    out.push(tick);
    return out;
  }
}

/** Student-side pose buffer: merges deltas and samples between ticks at a render time. */
export class PoseInterpolator {
  private snaps: { t: number; poses: Poses }[] = [];
  private offset: number | null = null;

  reset(): void {
    this.snaps = [];
  }

  /** A full scene's poses (resets history) or a tick's delta rows, at host time s. */
  push(s: number, rows: readonly PoseRow[], localNow: number, base?: Poses): void {
    const prev = base ?? this.snaps[this.snaps.length - 1]?.poses ?? new Map();
    const poses: Poses = new Map(prev);
    for (const [id, ...v] of rows) poses.set(id, v);
    if (this.snaps.length && s <= this.snaps[this.snaps.length - 1].t) this.snaps.pop();
    this.snaps.push({ t: s, poses });
    if (this.snaps.length > 30) this.snaps.shift();
    // Host clock offset: follow the smallest observed delay (network jitter only ever adds).
    const off = s - localNow;
    this.offset = this.offset === null ? off : Math.max(off, this.offset - 2);
  }

  /** Forget a thing set (after a full scene, the bodies are rebuilt). */
  seed(s: number, poses: Poses, localNow: number): void {
    this.snaps = [];
    this.push(s, [], localNow, poses);
  }

  /** Host time to render at for a local time. */
  renderTime(localNow: number, delay = INTERP_DELAY_MS): number {
    return localNow + (this.offset ?? 0) - delay;
  }

  /** Poses at host time t, with velocity (px per 1/60 s step) for vectors. */
  sample(t: number): Map<string, { v: number[]; vel: number[] }> {
    const out = new Map<string, { v: number[]; vel: number[] }>();
    const n = this.snaps.length;
    if (!n) return out;
    const j = this.snaps.findIndex((s) => s.t >= t);
    if (j <= 0) {
      // Before the buffer or past its end: hold the nearest snapshot.
      const at = j === 0 ? this.snaps[0] : this.snaps[n - 1];
      for (const [id, v] of at.poses) out.set(id, { v, vel: v.map(() => 0) });
      return out;
    }
    const a = this.snaps[j - 1];
    const b = this.snaps[j];
    const k = (t - a.t) / (b.t - a.t);
    const steps = (b.t - a.t) / (1000 / 60);
    for (const [id, vb] of b.poses) {
      const va = a.poses.get(id);
      if (!va || va.length !== vb.length) {
        out.set(id, { v: vb, vel: vb.map(() => 0) });
        continue;
      }
      const v: number[] = [];
      const vel: number[] = [];
      for (let j = 0; j < vb.length; j++) {
        let d = vb[j] - va[j];
        if (j % 3 === 2) d = Math.atan2(Math.sin(d), Math.cos(d)); // shortest turn
        v.push(va[j] + d * k);
        vel.push(d / steps);
      }
      out.set(id, { v, vel });
    }
    return out;
  }
}

/** `student.html#live=<hostPeerId>[&t=bc]` */
export function liveUrl(base: string, hostId: string, transport?: string): string {
  const u = new URL('student.html', base);
  u.hash = `live=${encodeURIComponent(hostId)}${transport ? `&t=${transport}` : ''}`;
  return u.toString();
}
export function parseLiveHash(hash: string): { host: string; transport: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const host = p.get('live');
  return host ? { host, transport: p.get('t') ?? 'peer' } : null;
}
/** Join codes are the host peer id's suffix: "livelab-live-K7Q2MX" ↔ "K7Q2MX". */
export const LIVE_PREFIX = 'livelab-live-';
export const codeToHost = (code: string) =>
  LIVE_PREFIX +
  code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
export const hostToCode = (id: string) => (id.startsWith(LIVE_PREFIX) ? id.slice(LIVE_PREFIX.length) : id);
