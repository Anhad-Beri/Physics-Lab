import { describe, it, expect, afterEach } from 'vitest';
import {
  makeKey,
  parseClient,
  parseHost,
  parsePhoneHash,
  phoneUrl,
  stateChanged,
  type RemoteState,
} from '../../src/live/protocol';
import { bcTransport, brokerOptions } from '../../src/live/peer';
import { PhoneRemoteHost } from '../../src/live/phoneRemote';
import { PhoneClient } from '../../src/live/phoneClient';

const base: RemoteState = {
  scene: 'Falling',
  step: '',
  notes: 'Ask: which lands first?',
  recording: 'idle',
  elapsed: 0,
  paused: false,
  timeScale: 1,
  locked: false,
};

const until = async (f: () => boolean, ms = 2000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe('phone remote protocol (spec 08 §2)', () => {
  it('validates messages both ways', () => {
    expect(parseClient({ type: 'cmd', name: 'next' })).toEqual({ type: 'cmd', name: 'next' });
    expect(parseClient(JSON.stringify({ type: 'hello', key: 'ABC123' }))).toEqual({
      type: 'hello',
      key: 'ABC123',
    });
    expect(parseClient({ type: 'cmd' })).toBeNull();
    expect(parseClient('not json')).toBeNull();
    expect(parseHost({ type: 'state', ...base })?.type).toBe('state');
    expect(parseHost({ type: 'state', scene: 1 })).toBeNull();
  });

  it('keys, links and change detection', () => {
    const k = makeKey();
    expect(k).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const url = phoneUrl('https://x.test/app/index.html?remote=bc', 'peer-1', k, 'bc');
    expect(url.startsWith('https://x.test/app/phone.html#peer=peer-1&key=')).toBe(true);
    expect(parsePhoneHash(new URL(url).hash)).toEqual({ peer: 'peer-1', key: k, transport: 'bc' });
    expect(parsePhoneHash('#peer=x')).toBeNull();
    expect(stateChanged(null, base)).toBe(true);
    expect(stateChanged(base, { ...base, elapsed: 400 })).toBe(false);
    expect(stateChanged(base, { ...base, elapsed: 1200 })).toBe(true);
    expect(stateChanged(base, { ...base, paused: true })).toBe(true);
  });

  it('broker URL → PeerJS options', () => {
    expect(brokerOptions('')).toEqual({});
    expect(brokerOptions('https://peer.school.org/myapp')).toEqual({
      host: 'peer.school.org',
      port: 443,
      path: '/myapp',
      secure: true,
    });
    expect(brokerOptions('http://localhost:9000/')).toMatchObject({ port: 9000, secure: false });
  });
});

describe('phone remote host ↔ client (BroadcastChannel transport)', () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    while (cleanup.length) cleanup.pop()!();
  });

  function makeHost(key = 'K3Y456') {
    const ran: string[] = [];
    let state = { ...base };
    let count = 0;
    const host = new PhoneRemoteHost({
      transport: bcTransport,
      key,
      id: `test-${Math.random().toString(36).slice(2)}`,
      run: (n) => {
        ran.push(n);
        if (n === 'pause') state = { ...state, paused: !state.paused };
        return true;
      },
      state: () => state,
      onCount: (n) => (count = n),
    });
    cleanup.push(() => host.destroy());
    return {
      host,
      ran,
      count: () => count,
      setState: (s: Partial<RemoteState>) => (state = { ...state, ...s }),
    };
  }

  it('the right key connects, gets state, and its commands run', async () => {
    const h = makeHost();
    await until(() => h.host.peerId !== null);
    const c = new PhoneClient(bcTransport, h.host.peerId!, 'K3Y456');
    cleanup.push(() => c.stop());
    c.start();
    await until(() => c.status === 'connected' && c.state !== null);
    expect(h.count()).toBe(1);
    expect(c.state?.scene).toBe('Falling');
    expect(c.state?.notes).toContain('which lands first');
    expect(c.send('next')).toBe(true);
    expect(c.send('release')).toBe(true);
    c.send('pause');
    await until(() => h.ran.length === 3);
    expect(h.ran).toEqual(['next', 'release', 'pause']);
    await until(() => c.state?.paused === true);
    // State pushes on change from the host's tick.
    h.setState({ scene: 'Ramps' });
    h.host.tick();
    await until(() => c.state?.scene === 'Ramps');
  });

  it('a wrong key is rejected and nothing runs; unknown commands are refused', async () => {
    const h = makeHost();
    await until(() => h.host.peerId !== null);
    const bad = new PhoneClient(bcTransport, h.host.peerId!, 'WRONG1');
    cleanup.push(() => bad.stop());
    bad.start();
    await until(() => bad.status === 'rejected');
    expect(bad.send('next')).toBe(false);
    expect(h.count()).toBe(0);

    const good = new PhoneClient(bcTransport, h.host.peerId!, 'K3Y456');
    cleanup.push(() => good.stop());
    good.start();
    await until(() => good.status === 'connected');
    good.send('deleteEverything');
    good.send('undo');
    await until(() => h.ran.length === 1);
    expect(h.ran).toEqual(['undo']);
  });

  it('reconnects automatically when the host comes back', async () => {
    const id = `test-re-${Math.random().toString(36).slice(2)}`;
    const mk = () =>
      new PhoneRemoteHost({ transport: bcTransport, key: 'K3Y456', id, run: () => true, state: () => base });
    let host = mk();
    const c = new PhoneClient(bcTransport, id, 'K3Y456');
    cleanup.push(() => c.stop());
    c.start();
    await until(() => c.status === 'connected');
    host.destroy();
    await until(() => c.status === 'reconnecting');
    host = mk();
    cleanup.push(() => host.destroy());
    await until(() => c.status === 'connected', 5000);
  }, 10_000);
});
