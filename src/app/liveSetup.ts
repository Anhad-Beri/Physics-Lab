import { signal } from '@preact/signals';
import QRCode from 'qrcode';
import { settings } from '../core/settings';
import { serializeScene } from '../lessons/sceneIO';
import { transportFor } from '../live/peer';
import { LiveHost } from '../live/liveHost';
import {
  codeToHost,
  encodeBodies,
  hostToCode,
  liveUrl,
  LiveEncoder,
  LIVE_HZ,
  MAX_STUDENTS,
  type CardWire,
  type LiveCapture,
  type StudentMsg,
} from '../live/liveState';
import { makeKey } from '../live/protocol';
import { cardView } from './cardSetup';
import { lesson, sceneIndex } from './lessonSetup';
import type { App } from './App';

export interface LiveUi {
  open: boolean;
  status: 'off' | 'starting' | 'live' | 'error';
  code: string;
  url: string;
  qr: string;
  count: number;
  error: string;
}
export const liveUi = signal<LiveUi>({
  open: false,
  status: 'off',
  code: '',
  url: '',
  qr: '',
  count: 0,
  error: '',
});
const patch = (p: Partial<LiveUi>) => (liveUi.value = { ...liveUi.value, ...p });
/** Student messages (votes) by student id; `null` = the student left. */
export const liveMessageListeners: ((who: string, m: StudentMsg | null) => void)[] = [];

/** Students' view of the scene: no speaker notes or step notes. */
function studentScene(app: App): unknown {
  const s = serializeScene(app);
  return { ...s, notes: '', steps: s.steps.map(({ notes: _n, ...st }) => st) };
}

/** Everything the host shows students this tick (spec 08 §4). */
export function captureLive(app: App, sceneSeq: number): LiveCapture {
  const poses = new Map<string, number[]>();
  const hidden: string[] = [];
  for (const t of app.lab.things) {
    poses.set(t.id, encodeBodies(t.bodies));
    if (t.hidden) hidden.push(t.id);
  }
  const l = lesson.value;
  const cv = cardView.value;
  const card: CardWire | null = cv.card
    ? {
        phase: cv.phase,
        card: {
          id: cv.card.id,
          question: cv.card.question,
          options: cv.card.options,
          answer: cv.card.answer,
        },
        votes: cv.votes,
      }
    : null;
  return {
    sceneKey: `${sceneSeq}|${hidden.join(',')}`,
    title: l?.title ?? app.scene?.title ?? 'LiveLab',
    idx: sceneIndex.value,
    n: l?.scenes.length ?? 1,
    scene: () => studentScene(app),
    poses,
    strokes: app.chalk.serialize(),
    laser: (app.laser?.trailsAt(app.now) ?? []).map((tr) => ({
      hand: tr.hand,
      pts: tr.points.map((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.a * 100) / 100]),
    })),
    caption: app.world.caption,
    card,
    clock: [app.clock.paused ? 1 : 0, app.clock.timeScale],
  };
}

/**
 * "🔴 Go live to students" (spec 08 §4): a host peer with a join code + QR; 15 Hz state to every
 * student. `?remote=bc` uses the same-browser BroadcastChannel transport (tests / demos).
 */
export function setupLive(app: App): { host: () => LiveHost | null } {
  let host: LiveHost | null = null;
  let enc = new LiveEncoder();
  let sceneSeq = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  app.bus.on('scene:load', () => sceneSeq++);
  const kind =
    typeof location !== 'undefined' && new URLSearchParams(location.search).get('remote') === 'bc'
      ? 'bc'
      : 'peer';

  const start = () => {
    if (host) return;
    const code = makeKey();
    enc = new LiveEncoder();
    patch({ status: 'starting', error: '', code });
    host = new LiveHost({
      transport: transportFor(kind, settings.value.live.brokerUrl),
      id: codeToHost(code),
      onReady: (id) => {
        const url = liveUrl(location.href, id, kind === 'bc' ? 'bc' : undefined);
        patch({ status: 'live', url, code: hostToCode(id) });
        QRCode.toDataURL(url, { margin: 1, width: 240 })
          .then((qr) => patch({ qr }))
          .catch(() => undefined);
      },
      onCount: (n) => {
        const was = liveUi.value.count;
        patch({ count: n });
        if (n > MAX_STUDENTS && was <= MAX_STUDENTS)
          app.toast(`More than ${MAX_STUDENTS} students: the live view may lag`, 'warn');
      },
      onError: (e) => {
        if (e === 'network' || e === 'server-error' || e === 'load-failed' || e === 'unavailable-id')
          patch({ status: 'error', error: e });
      },
      // A joiner needs the full scene and the current caption / card / clock: a fresh encoder sends
      // all of them with the next tick (≤ 67 ms), to everyone.
      onJoin: () => (enc = new LiveEncoder()),
      onMessage: (who, m) => liveMessageListeners.forEach((f) => f(who, m)),
      onLeave: (who) => liveMessageListeners.forEach((f) => f(who, null)),
    });
    timer = setInterval(() => {
      if (!host?.count) return;
      for (const m of enc.next(captureLive(app, sceneSeq), performance.now())) host.broadcast(m);
    }, 1000 / LIVE_HZ);
  };

  const stop = () => {
    clearInterval(timer);
    host?.destroy();
    host = null;
    patch({ status: 'off', url: '', qr: '', code: '', count: 0, open: false });
  };

  app.commands.register({
    name: 'goLive',
    label: '🔴 Go live to students',
    run: () => {
      start();
      patch({ open: true });
    },
  });
  app.commands.register({ name: 'goLiveStop', label: 'End the live class', run: stop });
  app.escapeHandlers.unshift(() => {
    if (!liveUi.value.open) return false;
    patch({ open: false });
    return true;
  });
  if (typeof window !== 'undefined') window.addEventListener('pagehide', stop);
  return { host: () => host };
}
