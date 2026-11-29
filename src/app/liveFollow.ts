import Matter from 'matter-js';
import { signal } from '@preact/signals';
import { LASER_TRAIL_MS } from '../drawing/laser';
import { loadScene } from '../lessons/sceneIO';
import type { Stroke } from '../lessons/schema';
import type { Caption } from '../render/frame';
import { transportFor, type TransportKind } from '../live/peer';
import { LiveClient, type LiveStatus } from '../live/liveClient';
import { encodeBodies, PoseInterpolator, type HostMsg, type TickMsg } from '../live/liveState';
import { settings } from '../core/settings';
import type { App } from './App';

export const liveFollowUi = signal<{
  status: LiveStatus | 'off';
  title: string;
  idx: number;
  n: number;
  count: number;
}>({
  status: 'off',
  title: '',
  idx: 0,
  n: 0,
  count: 0,
});
const patch = (p: Partial<typeof liveFollowUi.value>) =>
  (liveFollowUi.value = { ...liveFollowUi.value, ...p });

/**
 * Live class, student side (spec 08 §4): the host's scene, read-only. No local physics
 * (`app.liveFollow`); poses are interpolated between the host's 15 Hz ticks, ≈ 140 ms behind.
 */
export function setupLiveFollow(app: App, hostId: string, kind: TransportKind): LiveClient {
  app.liveFollow = true;
  const interp = new PoseInterpolator();
  const client = new LiveClient(transportFor(kind, settings.value.live.brokerUrl), hostId);
  client.onStatus = (status) => patch({ status });

  // Read-only: presses, holds and taps on the stage do nothing (card votes are handled before this).
  app.input?.interaction.interceptors.push({
    name: 'liveReadOnly',
    press: () => true,
    tap: () => true,
    hold: () => true,
  });

  const tick = (m: TickMsg) => {
    const now = performance.now();
    interp.push(m.s, m.p, now);
    if (m.strokes) {
      if (m.strokes.del.length) app.chalk.remove(m.strokes.del);
      for (const s of m.strokes.add) app.chalk.add(s as unknown as Stroke, app.now);
    }
    if (m.laser && app.laser) {
      app.laser.clear();
      for (const tr of m.laser)
        for (const [x, y, a] of tr.pts) app.laser.push(tr.hand, { x, y }, app.now - (1 - a) * LASER_TRAIL_MS);
    }
    if (m.caption !== undefined) app.world.caption = (m.caption as Caption | null) ?? null;
    if (m.card !== undefined) app.commands.run('cardApply', { state: m.card });
    if (m.clock) {
      const [paused, ts] = m.clock;
      if (paused && !app.clock.paused) app.pause();
      else if (!paused && app.clock.paused) app.resume();
      if (ts !== app.clock.timeScale) app.setTimeScale(ts);
    }
  };

  client.onMsg = (m: HostMsg) => {
    if (m.t === 'count') return patch({ count: m.n });
    if (m.t === 'full') {
      try {
        loadScene(app, m.scene);
      } catch (e) {
        console.warn('[live] bad scene from host', e);
        return;
      }
      const poses = new Map(app.lab.things.map((t) => [t.id, encodeBodies(t.bodies)]));
      interp.seed(m.s, poses, performance.now());
      patch({ title: m.title, idx: m.idx, n: m.n });
      return;
    }
    tick(m);
  };

  // Every frame, before rendering: put the bodies where the host had them ≈ 140 ms ago.
  app.hooks.interaction.push(() => {
    const sample = interp.sample(interp.renderTime(performance.now()));
    for (const t of app.lab.things) {
      const s = sample.get(t.id);
      if (!s) continue;
      t.bodies.forEach((b, i) => {
        const k = i * 3;
        if (s.v.length < k + 3) return;
        Matter.Body.setPosition(b, { x: s.v[k], y: s.v[k + 1] });
        Matter.Body.setAngle(b, s.v[k + 2]);
        Matter.Body.setVelocity(b, { x: s.vel[k], y: s.vel[k + 1] });
      });
    }
  });
  // My pick on a card is my vote (changeable until the teacher reveals).
  app.bus.on('card:vote', ({ id, option }) => {
    if (client.send({ t: 'vote', card: id, option })) app.toast(`Voted ${'ABCD'[option]}`, 'success');
  });
  client.start();
  patch({ status: 'connecting' });
  return client;
}
