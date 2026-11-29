/**
 * Transport for the phone remote (and later live students): a host that accepts connections and a
 * client that connects to it. PeerJS (WebRTC data channels) in real use; a BroadcastChannel
 * transport (same browser, any tab) for tests and local demos.
 */
export interface Conn {
  send(msg: unknown): void;
  close(): void;
  onOpen(cb: () => void): void;
  onData(cb: (data: unknown) => void): void;
  onClose(cb: () => void): void;
}

export interface Host {
  onReady(cb: (id: string) => void): void;
  onConnection(cb: (c: Conn) => void): void;
  onError(cb: (err: string) => void): void;
  destroy(): void;
}

export interface Transport {
  host(id?: string): Host;
  connect(hostId: string): { conn: Conn; destroy(): void; onError(cb: (err: string) => void): void };
}

export type TransportKind = 'peer' | 'bc';

/** Small event helper: keeps callbacks and replays a "ready"-style value to late listeners. */
class Emitter<T> {
  private cbs: ((v: T) => void)[] = [];
  emit(v: T) {
    for (const c of [...this.cbs]) c(v);
  }
  on(cb: (v: T) => void) {
    this.cbs.push(cb);
  }
}

// ---------- BroadcastChannel transport ----------

interface BcMsg {
  kind: 'open' | 'opened' | 'data' | 'close';
  from: string;
  to: string;
  data?: unknown;
}

const rid = () => Math.random().toString(36).slice(2, 10);

class BcConn implements Conn {
  readonly opened = new Emitter<void>();
  readonly data = new Emitter<unknown>();
  readonly closed = new Emitter<void>();
  open = false;
  private done = false;
  constructor(
    private ch: BroadcastChannel,
    private me: string,
    private other: string,
  ) {}
  send(msg: unknown) {
    if (this.open && !this.done)
      this.ch.postMessage({ kind: 'data', from: this.me, to: this.other, data: msg } satisfies BcMsg);
  }
  close() {
    if (this.done) return;
    this.ch.postMessage({ kind: 'close', from: this.me, to: this.other } satisfies BcMsg);
    this.markClosed();
  }
  markClosed() {
    if (this.done) return;
    this.done = true;
    this.open = false;
    this.closed.emit();
  }
  onOpen(cb: () => void) {
    if (this.open) cb();
    else this.opened.on(cb);
  }
  onData(cb: (d: unknown) => void) {
    this.data.on(cb);
  }
  onClose(cb: () => void) {
    this.closed.on(cb);
  }
}

export const bcTransport: Transport = {
  host(id = `bc-${rid()}`) {
    const ch = new BroadcastChannel(`livelab-peer-${id}`);
    const conns = new Map<string, BcConn>();
    const ready = new Emitter<string>();
    const connection = new Emitter<Conn>();
    ch.onmessage = (e: MessageEvent<BcMsg>) => {
      const m = e.data;
      if (m.to !== id) return;
      if (m.kind === 'open') {
        conns.get(m.from)?.markClosed();
        const c = new BcConn(ch, id, m.from);
        conns.set(m.from, c);
        connection.emit(c);
        c.open = true;
        ch.postMessage({ kind: 'opened', from: id, to: m.from } satisfies BcMsg);
        c.opened.emit();
      } else if (m.kind === 'data') conns.get(m.from)?.data.emit(m.data);
      else if (m.kind === 'close') {
        conns.get(m.from)?.markClosed();
        conns.delete(m.from);
      }
    };
    let isReady = false;
    queueMicrotask(() => {
      isReady = true;
      ready.emit(id);
    });
    return {
      onReady: (cb) => (isReady ? cb(id) : ready.on(cb)),
      onConnection: (cb) => connection.on(cb),
      onError: () => undefined,
      destroy: () => {
        for (const c of conns.values()) c.close();
        ch.close();
      },
    };
  },
  connect(hostId) {
    const me = `c-${rid()}`;
    const ch = new BroadcastChannel(`livelab-peer-${hostId}`);
    const c = new BcConn(ch, me, hostId);
    ch.onmessage = (e: MessageEvent<BcMsg>) => {
      const m = e.data;
      if (m.to !== me) return;
      if (m.kind === 'opened') {
        c.open = true;
        c.opened.emit();
      } else if (m.kind === 'data') c.data.emit(m.data);
      else if (m.kind === 'close') c.markClosed();
    };
    ch.postMessage({ kind: 'open', from: me, to: hostId } satisfies BcMsg);
    // No host answering within 3 s counts as a dropped connection (the client retries).
    const t = setTimeout(() => {
      if (!c.open) c.markClosed();
    }, 3000);
    return {
      conn: c,
      onError: () => undefined,
      destroy: () => {
        clearTimeout(t);
        c.close();
        ch.close();
      },
    };
  },
};

// ---------- PeerJS transport ----------

/** PeerJS options from the broker setting ('' = the public PeerJS cloud broker). */
export function brokerOptions(url: string): Record<string, unknown> {
  if (!url.trim()) return {};
  try {
    const u = new URL(url);
    const secure = u.protocol === 'https:' || u.protocol === 'wss:';
    return {
      host: u.hostname,
      port: u.port ? Number(u.port) : secure ? 443 : 80,
      path: u.pathname || '/',
      secure,
    };
  } catch {
    return {};
  }
}

type PeerLike = {
  on(ev: string, cb: (...a: never[]) => void): void;
  connect(id: string, o?: unknown): DataConnLike;
  destroy(): void;
  disconnected?: boolean;
  reconnect?(): void;
};
type DataConnLike = {
  on(ev: string, cb: (...a: never[]) => void): void;
  send(d: unknown): void;
  close(): void;
  open: boolean;
};

function wrapConn(dc: DataConnLike): Conn {
  return {
    send: (m) => {
      if (dc.open) dc.send(m);
    },
    close: () => dc.close(),
    onOpen: (cb) => (dc.open ? cb() : dc.on('open', cb)),
    onData: (cb) => dc.on('data', cb as (...a: never[]) => void),
    onClose: (cb) => {
      dc.on('close', cb);
      dc.on('error', cb);
    },
  };
}

/** PeerJS is loaded lazily (only when a remote is used). */
export function peerTransport(brokerUrl: string): Transport {
  const opts = brokerOptions(brokerUrl);
  const load = () =>
    import('peerjs').then((m) => m.Peer as unknown as new (id?: string, o?: unknown) => PeerLike);
  return {
    host(id) {
      const ready = new Emitter<string>();
      const connection = new Emitter<Conn>();
      const error = new Emitter<string>();
      let peer: PeerLike | null = null;
      let dead = false;
      void load()
        .then((Peer) => {
          if (dead) return;
          peer = id ? new Peer(id, opts) : new Peer(undefined, opts);
          peer.on('open', ((pid: string) => ready.emit(pid)) as (...a: never[]) => void);
          peer.on('connection', ((dc: DataConnLike) => connection.emit(wrapConn(dc))) as (
            ...a: never[]
          ) => void);
          peer.on('disconnected', () => {
            // Lost the broker (existing data channels keep working); try to get it back.
            if (!dead) setTimeout(() => peer?.reconnect?.(), 2000);
          });
          peer.on('error', ((e: { type?: string }) => error.emit(e?.type ?? 'error')) as (
            ...a: never[]
          ) => void);
        })
        .catch(() => error.emit('load-failed'));
      return {
        onReady: (cb) => ready.on(cb),
        onConnection: (cb) => connection.on(cb),
        onError: (cb) => error.on(cb),
        destroy: () => {
          dead = true;
          peer?.destroy();
        },
      };
    },
    connect(hostId) {
      const opened = new Emitter<void>();
      const data = new Emitter<unknown>();
      const closed = new Emitter<void>();
      const error = new Emitter<string>();
      let peer: PeerLike | null = null;
      let dc: DataConnLike | null = null;
      let isOpen = false;
      let isClosed = false;
      const close = () => {
        if (isClosed) return;
        isClosed = true;
        isOpen = false;
        closed.emit();
      };
      void load()
        .then((Peer) => {
          peer = new Peer(undefined, opts);
          peer.on('open', () => {
            dc = peer!.connect(hostId, { reliable: true });
            dc.on('open', () => {
              isOpen = true;
              opened.emit();
            });
            dc.on('data', ((d: unknown) => data.emit(d)) as (...a: never[]) => void);
            dc.on('close', close);
            dc.on('error', close);
          });
          peer.on('error', ((e: { type?: string }) => {
            error.emit(e?.type ?? 'error');
            close();
          }) as (...a: never[]) => void);
          peer.on('disconnected', close);
        })
        .catch(() => {
          error.emit('load-failed');
          close();
        });
      const conn: Conn = {
        send: (m) => {
          if (isOpen && dc) dc.send(m);
        },
        close: () => dc?.close(),
        onOpen: (cb) => (isOpen ? cb() : opened.on(cb)),
        onData: (cb) => data.on(cb),
        onClose: (cb) => (isClosed ? cb() : closed.on(cb)),
      };
      return {
        conn,
        onError: (cb) => error.on(cb),
        destroy: () => {
          isClosed = true;
          dc?.close();
          peer?.destroy();
        },
      };
    },
  };
}

export const transportFor = (kind: string, brokerUrl = ''): Transport =>
  kind === 'bc' ? bcTransport : peerTransport(brokerUrl);
