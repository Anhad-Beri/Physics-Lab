import { z } from 'zod';

/** Phone remote protocol (spec 08 §2). Every message is JSON over a data channel. */

/** Commands a phone may run on the host (anything else is refused). */
export const PHONE_COMMANDS = [
  'prev',
  'next',
  'release',
  'pause',
  'slowmo',
  'replay',
  'undo',
  'reset',
  'record',
  'lock',
] as const;
export type PhoneCommand = (typeof PHONE_COMMANDS)[number];

export const ClientMsg = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), key: z.string().max(32) }),
  z.object({
    type: z.literal('cmd'),
    name: z.string().max(40),
    args: z.record(z.string(), z.unknown()).optional(),
  }),
]);
export type ClientMsg = z.infer<typeof ClientMsg>;

export const RemoteState = z.object({
  scene: z.string(),
  step: z.string(),
  notes: z.string(),
  recording: z.enum(['idle', 'countdown', 'recording', 'paused', 'finalizing']).or(z.string()),
  /** Recording time in ms (0 when not recording). */
  elapsed: z.number(),
  paused: z.boolean(),
  timeScale: z.number(),
  locked: z.boolean(),
});
export type RemoteState = z.infer<typeof RemoteState>;

export const HostMsg = z.discriminatedUnion('type', [
  z.object({ type: z.literal('welcome') }),
  z.object({ type: z.literal('reject'), reason: z.string() }),
  z.object({ type: z.literal('state') }).merge(RemoteState),
  z.object({ type: z.literal('ack'), name: z.string(), ok: z.boolean() }),
]);
export type HostMsg = z.infer<typeof HostMsg>;

export function parseClient(raw: unknown): ClientMsg | null {
  const r = ClientMsg.safeParse(typeof raw === 'string' ? safeJson(raw) : raw);
  return r.success ? r.data : null;
}
export function parseHost(raw: unknown): HostMsg | null {
  const r = HostMsg.safeParse(typeof raw === 'string' ? safeJson(raw) : raw);
  return r.success ? r.data : null;
}
function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export const isPhoneCommand = (n: string): n is PhoneCommand =>
  (PHONE_COMMANDS as readonly string[]).includes(n);

/** Random 6-character key (no look-alike characters). */
export function makeKey(rand: () => number = Math.random): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let k = '';
  for (let i = 0; i < 6; i++) k += A[Math.floor(rand() * A.length)];
  return k;
}

/** The phone page link: `phone.html#peer=<id>&key=<key>` (plus `&t=bc` for the test transport). */
export function phoneUrl(base: string, peer: string, key: string, transport?: string): string {
  const u = new URL('phone.html', base);
  u.hash = `peer=${encodeURIComponent(peer)}&key=${encodeURIComponent(key)}${transport ? `&t=${transport}` : ''}`;
  return u.toString();
}

export function parsePhoneHash(hash: string): { peer: string; key: string; transport: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const peer = p.get('peer');
  const key = p.get('key');
  if (!peer || !key) return null;
  return { peer, key, transport: p.get('t') ?? 'peer' };
}

/** Only send state when something the phone shows changed (elapsed in whole seconds). */
export function stateChanged(a: RemoteState | null, b: RemoteState): boolean {
  if (!a) return true;
  return (
    a.scene !== b.scene ||
    a.step !== b.step ||
    a.notes !== b.notes ||
    a.recording !== b.recording ||
    Math.floor(a.elapsed / 1000) !== Math.floor(b.elapsed / 1000) ||
    a.paused !== b.paused ||
    a.timeScale !== b.timeScale ||
    a.locked !== b.locked
  );
}
