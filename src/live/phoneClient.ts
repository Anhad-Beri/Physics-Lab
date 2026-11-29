import type { Transport } from './peer';
import { parseHost, type RemoteState } from './protocol';

export type ClientStatus = 'connecting' | 'connected' | 'reconnecting' | 'rejected';

/**
 * Phone side of the remote (spec 08 §2): says hello with the key, keeps the latest state, and
 * reconnects automatically (1 s, 2 s, 4 s … up to 8 s) until the host rejects the key.
 */
export class PhoneClient {
  status: ClientStatus = 'connecting';
  state: RemoteState | null = null;
  onChange: () => void = () => undefined;
  private link: ReturnType<Transport['connect']> | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private transport: Transport,
    private peer: string,
    private key: string,
  ) {}

  start(): void {
    this.stopped = false;
    this.open();
  }

  private open(): void {
    const link = this.transport.connect(this.peer);
    this.link = link;
    const c = link.conn;
    c.onOpen(() => c.send({ type: 'hello', key: this.key }));
    c.onData((raw) => {
      const m = parseHost(raw);
      if (!m) return;
      if (m.type === 'welcome') {
        this.retry = 0;
        this.set('connected');
      } else if (m.type === 'reject') {
        this.stopped = true;
        this.set('rejected');
      } else if (m.type === 'state') {
        const { type: _t, ...s } = m;
        this.state = s;
        this.onChange();
      }
    });
    c.onClose(() => {
      if (this.link !== link) return;
      this.link = null;
      if (this.stopped) return;
      this.set('reconnecting');
      const wait = Math.min(8000, 1000 * 2 ** this.retry++);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        link.destroy();
        if (!this.stopped) this.open();
      }, wait);
    });
  }

  private set(s: ClientStatus): void {
    this.status = s;
    this.onChange();
  }

  send(name: string, args?: Record<string, unknown>): boolean {
    if (this.status !== 'connected' || !this.link) return false;
    this.link.conn.send({ type: 'cmd', name, ...(args ? { args } : {}) });
    return true;
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.link?.destroy();
    this.link = null;
  }
}
