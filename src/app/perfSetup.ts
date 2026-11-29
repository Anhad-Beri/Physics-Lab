import { effect } from '@preact/signals';
import { settings } from '../core/settings';
import { store } from '../core/store';
import { PerfMonitor, perfCaps, type PerfCaps } from '../core/perfMonitor';
import { setWaveCellPx } from '../equipment/waveTank';
import { setGasMaxParticles } from '../equipment/gasBox';
import type { App } from './App';

/** Threshold above which hand detection should move to a Web Worker (spec 09 §4). */
export const WORKER_THRESHOLD_MS = 8;

/** Performance mode: monitor frame times, apply caps to detection, DPR and effects. */
/**
 * `deterministic`: e2e/test runs ignore the device heuristic and slow frames (CI machines are slow and
 * small), unless the page asks for it with ?perf.
 */
export function setupPerf(app: App, onDpr?: () => void, opts: { deterministic?: boolean } = {}): PerfMonitor {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const env = opts.deterministic ? {} : { cores: nav?.hardwareConcurrency, ua: nav?.userAgent };
  const mon = new PerfMonitor(env, opts.deterministic ? { slowWindowMs: Infinity } : {});
  const apply = (on: boolean) => {
    const caps = perfCaps(on, settings.value.hands.maxHands);
    const dprChanged = app.perf.dprCap !== caps.dprCap;
    app.perf = caps;
    app.detectIntervalMs = caps.detectIntervalMs;
    app.maxHands = caps.maxHands;
    setWaveCellPx(caps.waveCellPx);
    setGasMaxParticles(caps.gasParticles);
    store.perfMode.value = on;
    if (dprChanged) onDpr?.();
  };
  mon.onChange = (on, reason) => {
    apply(on);
    if (reason === 'slow')
      app.toast('⚡ Performance mode on: this computer is busy, effects reduced', 'info');
    else if (!on && mon.mode === 'auto') app.toast('Performance mode off');
  };
  // Settings: mode and the user's max hands.
  effect(() => {
    const s = settings.value;
    if (s.performance.mode !== mon.mode) mon.setMode(s.performance.mode, app.now);
    apply(mon.active);
  });
  let warned = false;
  app.hooks.output.push((now, realDt) => {
    mon.sample(now, realDt);
    const d = app.hands?.detectMs ?? 0;
    if (!warned && d > WORKER_THRESHOLD_MS) {
      warned = true;
      console.info(
        `[perf] hand detection ${d.toFixed(1)} ms > ${WORKER_THRESHOLD_MS} ms (see DECISIONS: worker)`,
      );
    }
  });
  app.perfMonitor = mon;
  return mon;
}

export type { PerfCaps };
