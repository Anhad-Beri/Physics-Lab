import { signal } from '@preact/signals';
import QRCode from 'qrcode';
import { settings } from '../core/settings';
import { store } from '../core/store';
import { transportFor } from '../live/peer';
import { PhoneRemoteHost } from '../live/phoneRemote';
import { makeKey, phoneUrl, type RemoteState } from '../live/protocol';
import { lesson, sceneIndex } from './lessonSetup';
import { currentNotes } from './notesSetup';
import type { App } from './App';

export interface PhoneUi {
  open: boolean;
  status: 'off' | 'starting' | 'ready' | 'error';
  url: string;
  qr: string;
  count: number;
  error: string;
}
export const phoneUi = signal<PhoneUi>({ open: false, status: 'off', url: '', qr: '', count: 0, error: '' });
const patch = (p: Partial<PhoneUi>) => (phoneUi.value = { ...phoneUi.value, ...p });

/** What the phone shows (spec 08 §2). */
export function remoteState(): RemoteState {
  const l = lesson.value;
  const notes = currentNotes.value;
  const rec = store.recorder.value;
  return {
    scene: l?.scenes[sceneIndex.value]?.title ?? '',
    step: notes.stepLabel,
    notes: [notes.step, notes.scene].filter(Boolean).join('\n\n'),
    recording: rec,
    elapsed: rec === 'recording' || rec === 'paused' ? store.recordElapsed.value : 0,
    paused: store.paused.value,
    timeScale: store.timeScale.value,
    locked: store.gestureLocked.value,
  };
}

/**
 * Phone remote host (spec 08 §2): "📱 Phone remote" opens a QR code for phone.html with this
 * session's peer id and a random key. Phone commands run through the same app commands as keys.
 * `?remote=bc` uses the same-browser BroadcastChannel transport (tests / demos without a broker).
 */
export function setupPhone(app: App): { host: () => PhoneRemoteHost | null } {
  let host: PhoneRemoteHost | null = null;
  const transportKind =
    typeof location !== 'undefined' && new URLSearchParams(location.search).get('remote') === 'bc'
      ? 'bc'
      : 'peer';

  const start = () => {
    if (host) return;
    const key = makeKey();
    patch({ status: 'starting', error: '' });
    host = new PhoneRemoteHost({
      transport: transportFor(transportKind, settings.value.live.brokerUrl),
      key,
      run: (name, args) => {
        app.bus.emit('phone:command', { name });
        return app.commands.has(name) && app.commands.run(name, args);
      },
      state: remoteState,
      onCount: (n) => {
        const was = phoneUi.value.count;
        patch({ count: n });
        if (n > was) app.toast('📱 Phone remote connected', 'success');
        else if (n < was) app.toast('📱 Phone remote disconnected', 'info');
      },
      onReady: (id) => {
        const url = phoneUrl(location.href, id, key, transportKind === 'bc' ? 'bc' : undefined);
        patch({ status: 'ready', url });
        QRCode.toDataURL(url, { margin: 1, width: 240 })
          .then((qr) => patch({ qr }))
          .catch(() => undefined);
      },
      onError: (e) => {
        if (e === 'network' || e === 'server-error' || e === 'load-failed' || e === 'unavailable-id')
          patch({ status: 'error', error: e });
      },
    });
  };

  const stop = () => {
    host?.destroy();
    host = null;
    patch({ status: 'off', url: '', qr: '', count: 0 });
  };

  app.commands.register({
    name: 'phoneRemote',
    label: '📱 Phone remote',
    run: () => {
      start();
      patch({ open: true });
    },
  });
  app.commands.register({ name: 'phoneRemoteStop', label: 'Disconnect phone remote', run: stop });
  const timer = setInterval(() => host?.tick(), 250);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => clearInterval(timer));
  return { host: () => host };
}
