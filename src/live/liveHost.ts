import type { Conn, Host, Transport } from './peer';
import { MAX_STUDENTS, parseStudentMsg, type HostMsg, type StudentMsg } from './liveState';

export interface LiveHostOpts {
  transport: Transport;
  /** Requested peer id (the join code is its suffix). */
  id?: string;
  onReady(id: string): void;
  onCount(n: number): void;
  onError(e: string): void;
  /** A student said hello: send them the full state. */
  onJoin(send: (m: HostMsg) => void): void;
  /** A student message (votes) from connection `who`. */
  onMessage?(who: string, m: StudentMsg): void;
  /** A student left (their vote goes). */
  onLeave?(who: string): void;
}

let seq = 0;

/**
 * Live class host (spec 08 §4): PeerJS mesh from the host (one data channel per student). Students are
 * counted once they say hello; everything the host broadcasts goes to all of them.
 */
export class LiveHost {
  private host: Host;
  private students = new Map<Conn, string>();
  private warned = false;

  constructor(private o: LiveHostOpts) {
    this.host = o.transport.host(o.id);
    this.host.onReady((id) => o.onReady(id));
    this.host.onError((e) => o.onError(e));
    this.host.onConnection((c) => this.accept(c));
  }

  get count(): number {
    return this.students.size;
  }

  /** Above 40 students the mesh gets heavy: warn once (still accepted). */
  get overLimit(): boolean {
    return this.students.size > MAX_STUDENTS;
  }

  private accept(c: Conn): void {
    c.onData((raw) => {
      const m = parseStudentMsg(raw);
      if (!m) return;
      if (m.t === 'hello') {
        if (!this.students.has(c)) {
          this.students.set(c, `s${++seq}`);
          this.changed();
        }
        this.o.onJoin((msg) => c.send(msg));
        return;
      }
      const who = this.students.get(c);
      if (who) this.o.onMessage?.(who, m);
    });
    c.onClose(() => {
      const who = this.students.get(c);
      if (!who) return;
      this.students.delete(c);
      this.o.onLeave?.(who);
      this.changed();
    });
  }

  private changed(): void {
    this.o.onCount(this.students.size);
    if (this.overLimit && !this.warned) this.warned = true;
    this.broadcast({ t: 'count', n: this.students.size });
  }

  broadcast(m: HostMsg): void {
    for (const c of this.students.keys()) c.send(m);
  }

  destroy(): void {
    for (const c of this.students.keys()) c.close();
    this.students.clear();
    this.host.destroy();
  }
}
