import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import type { BodySample } from '../teaching/replay';
import { ReplayBuffer } from '../teaching/replay';
import { Replayer } from '../teaching/replayer';
import type { GestureEvent } from '../input/types';
import type { Lab } from '../sim/lab';
import type { Layer } from '../render/renderer';
import { STEP_S } from '../core/units';
import type { App } from './App';

/** True while an instant replay is playing (toolbar button state, badge). */
export const replaying = signal(false);
/** Scrubber state (HTML, bottom of the stage while paused). */
export const scrub = signal<{ t: number; t0: number; t1: number } | null>(null);

/** Every dynamic body of the lab as replay samples (key = thing id # body index). */
export function* labSamples(lab: Lab): Generator<BodySample> {
  for (const t of lab.things) {
    for (let i = 0; i < t.bodies.length; i++) {
      const b = t.bodies[i];
      if (b.isStatic) continue;
      yield { key: `${t.id}#${i}`, x: b.position.x, y: b.position.y, angle: b.angle };
    }
  }
}

/**
 * Replay buffer recording (spec 04 §2) after every fixed step, plus instant replay: `Q`, the toolbar
 * button, "replay that" or the callMe pose plays the last N s at 0.25× with a recorded badge and trails,
 * then returns to the paused live state (or auto-resumes, setting).
 */
export function setupReplay(app: App): ReplayBuffer {
  const buf = new ReplayBuffer();
  app.replay = buf;
  app.hooks.postStep.push(() => buf.record(app.lab.simTime, labSamples(app.lab)));
  app.bus.on('scene:load', () => {
    replayer.stop();
    replayer.cancelScrub();
    scrub.value = null;
    buf.clear();
  });

  const replayer = new Replayer(buf, {
    things: () => app.lab.things,
    isPaused: () => app.clock.paused,
    pause: () => app.pause(),
    resume: () => app.resume(),
  });
  app.replayer = replayer;
  replayer.onEnd = (how) => {
    replaying.value = false;
    if (how === 'finished' && settings.value.physics.autoResumeAfterReplay && replayer.resumeWanted)
      app.resume();
    else app.toast('Replay done: press ▶ (P) to resume', 'info');
  };

  const start = () => {
    if (replayer.active) {
      replayer.stop();
      return;
    }
    if (!replayer.start(settings.value.physics.replaySeconds, app.now)) {
      app.toast('Nothing to replay yet: let something move first', 'info');
      return;
    }
    replaying.value = true;
  };
  app.commands.register({ name: 'replay', label: 'Instant replay', keys: ['Q'], run: start });

  // Scrubber: drag through the buffer while paused; Resume from here (undoable) or back to live.
  app.commands.register({
    name: 'scrubTo',
    label: 'Scrub replay',
    run: (args) => {
      if (!replayer.scrubbing && !replayer.startScrub()) return;
      replayer.scrubTo(Number(args?.t ?? buf.lastTime));
      scrub.value = { t: replayer.t, t0: buf.firstTime, t1: buf.lastTime };
    },
  });
  app.commands.register({
    name: 'scrubResume',
    label: 'Resume from here',
    run: () => {
      const t = replayer.resumeFromHere(() => app.beforeMutate?.('resume from here'));
      scrub.value = null;
      if (t === null) return;
      app.lab.world.stepCount = Math.round(t / STEP_S);
      app.resume();
    },
  });
  app.commands.register({
    name: 'scrubCancel',
    label: 'Back to live',
    run: () => {
      replayer.cancelScrub();
      scrub.value = null;
    },
  });
  // Resuming (P) while scrubbing goes back to the live state first.
  app.bus.on('clock:resume', () => {
    if (replayer.scrubbing) {
      replayer.cancelScrub();
      scrub.value = null;
    }
  });
  app.escapeHandlers.unshift(() => {
    if (replayer.scrubbing) {
      app.commands.run('scrubCancel');
      return true;
    }
    if (!replayer.active) return false;
    replayer.stop();
    return true;
  });
  // Call-me hold → instant replay (PoseStage poseHold; the other poses live in poseActions).
  app.input?.interaction.listeners.push((e: GestureEvent) => {
    if (e.kind === 'poseHold' && e.pose === 'callMe') start();
  });
  // Any press on the stage stops a replay instead of grabbing a replay ghost.
  app.input?.interaction.interceptors.push({
    name: 'replay',
    press: () => {
      if (!replayer.active) return false;
      replayer.stop();
      return true;
    },
  });

  app.hooks.frame.push(() => replayer.update(app.now));
  app.addLayer(replayLayer(replayer, buf));
  return buf;
}

function replayLayer(r: Replayer, buf: ReplayBuffer): Layer {
  return {
    name: 'replay',
    order: 115,
    enabled: () => r.active,
    draw(g, f) {
      const [i0, i1] = r.frames();
      // Trails of every body over the replayed span so far.
      g.save();
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.strokeStyle = f.rc.theme.accent;
      g.globalAlpha = 0.6;
      const keys = new Set(buf.frame(i1).bodies.map((b) => b.key));
      for (const k of keys) {
        const p = buf.path(k, i0, i1);
        if (p.length < 2) continue;
        g.beginPath();
        p.forEach((q, j) => (j ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
        g.stroke();
      }
      g.restore();
      // Badge (recorded).
      const text = `⟲ REPLAY ${r.speed}×`;
      g.save();
      g.font = `800 ${f.rc.bigText ? 30 : 24}px system-ui, sans-serif`;
      const w = g.measureText(text).width + 28;
      g.fillStyle = 'rgba(255,93,108,.9)';
      g.beginPath();
      g.roundRect(800 - w / 2, 24, w, 44, 22);
      g.fill();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 800, 47);
      g.restore();
    },
  };
}
