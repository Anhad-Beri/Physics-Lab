import type { Conn, Host, Transport } from './peer';
import { isPhoneCommand, parseClient, stateChanged, type RemoteState } from './protocol';

export interface PhoneHostOpts {
  transport: Transport;
  key: string;
  /** Runs an allowed command; returns whether it did something. */
  run(name: string, args?: Record<string, unknown>): boolean;
  state(): RemoteState;
  onCount?(n: number): void;
  onReady?(peerId: string): void;
  onError?(err: string): void;
  /** Fixed peer id (tests); random otherwise. */
  id?: string;
}

/**
 * Host side of the phone remote (spec 08 §2): only a client that says hello with the matching key
 * may send commands; it then gets the state on every change.
 */
export class PhoneRemoteHost {
  private host: Host;
  private clients = new Map<Conn, { authed: boolean; last: RemoteState | null }>();
  peerId: string | null = null;

  constructor(private o: PhoneHostOpts) {
    this.host = o.transport.host(o.id);
    this.host.onReady((id) => {
      this.peerId = id;
      o.onReady?.(id);
    });
    this.host.onError((e) => o.onError?.(e));
    this.host.onConnection((c) => this.accept(c));
  }

  get count(): number {
    return [...this.clients.values()].filter((c) => c.authed).length;
  }

  private accept(c: Conn): void {
    const info = { authed: false, last: null as RemoteState | null };
    this.clients.set(c, info);
    // A connection that never proves the key is dropped.
    const timer = setTimeout(() => {
      if (!info.authed) c.close();
    }, 10_000);
    c.onData((raw) => {
      const m = parseClient(raw);
      if (!m) return;
      if (m.type === 'hello') {
        if (m.key !== this.o.key) {
          c.send({ type: 'reject', reason: 'wrong key' });
          setTimeout(() => c.close(), 50);
          return;
        }
        info.authed = true;
        clearTimeout(timer);
        c.send({ type: 'welcome' });
        this.o.onCount?.(this.count);
        this.push(c, true);
        return;
      }
      if (!info.authed) return;
      const ok = isPhoneCommand(m.name) ? this.o.run(m.name, m.args) : false;
      c.send({ type: 'ack', name: m.name, ok });
      this.push(c, false);
    });
    c.onClose(() => {
      clearTimeout(timer);
      const was = info.authed;
      this.clients.delete(c);
      if (was) this.o.onCount?.(this.count);
    });
  }

  private push(c: Conn, force: boolean): void {
    const info = this.clients.get(c);
    if (!info?.authed) return;
    const s = this.o.state();
    if (!force && !stateChanged(info.last, s)) return;
    info.last = s;
    c.send({ type: 'state', ...s });
  }

  /** Call regularly (e.g. 4 Hz): sends the state to each phone when it changed. */
  tick(): void {
    for (const c of this.clients.keys()) this.push(c, false);
  }

  destroy(): void {
    for (const c of this.clients.keys()) c.close();
    this.clients.clear();
    this.host.destroy();
  }
}
