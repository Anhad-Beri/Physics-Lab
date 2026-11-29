import type { Transport } from './peer';
import { parseHostMsg, type HostMsg, type StudentMsg } from './liveState';

export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'ended';

/**
 * Student side of a live class (spec 08 §4): says hello, hands every host message to `onMsg`, and
 * reconnects (1 s, 2 s, 4 s … up to 8 s) when the link drops.
 */
export class LiveClient {
  status: LiveStatus = 'connecting';
  onStatus: (s: LiveStatus) => void = () => undefined;
  onMsg: (m: HostMsg) => void = () => undefined;
  private link: ReturnType<Transport['connect']> | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private transport: Transport,
    private hostId: string,
  ) {}

  start(): void {
    this.stopped = false;
    this.open();
  }

  private open(): void {
    const link = this.transport.connect(this.hostId);
    this.link = link;
    const c = link.conn;
    c.onOpen(() => c.send({ t: 'hello' } satisfies StudentMsg));
    c.onData((raw) => {
      const m = parseHostMsg(raw);
      if (!m) return;
      if (this.status !== 'live') {
        this.retry = 0;
        this.set('live');
      }
      this.onMsg(m);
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

  private set(s: LiveStatus): void {
    this.status = s;
    this.onStatus(s);
  }

  send(m: StudentMsg): boolean {
    if (this.status !== 'live' || !this.link) return false;
    this.link.conn.send(m);
    return true;
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.link?.destroy();
    this.link = null;
    this.set('ended');
  }
}
