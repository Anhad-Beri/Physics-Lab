import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { setupPerf } from '../../src/app/perfSetup';
import { EventBus } from '../../src/core/events';
import { PerfMonitor, lowEndDevice, perfCaps } from '../../src/core/perfMonitor';
import { settings, defaultSettings } from '../../src/core/settings';
import { store } from '../../src/core/store';

/** Feed frames of `ms` duration for `forMs` of wall time. */
function load(m: PerfMonitor, t0: number, ms: number, forMs: number): number {
  let t = t0;
  for (; t < t0 + forMs; t += ms) m.sample(t, ms);
  return t;
}

describe('performance mode (spec 09 §4)', () => {
  it('auto turns on after 3 s of > 20 ms frames, not before; off again after sustained fast frames', () => {
    const m = new PerfMonitor({ cores: 8 });
    const changes: boolean[] = [];
    m.onChange = (on) => changes.push(on);
    let t = load(m, 0, 16.7, 5000);
    expect(m.active).toBe(false);
    t = load(m, t, 35, 2500); // a bit under 3 s at 35 ms (incl. average ramp-up)
    expect(m.active).toBe(false);
    t = load(m, t, 35, 1500);
    expect(m.active).toBe(true);
    expect(m.reason).toBe('slow');
    t = load(m, t, 8, 10000);
    expect(m.active).toBe(true); // hysteresis: needs 15 s
    load(m, t, 8, 6000);
    expect(m.active).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it('a short hitch (1 s of slow frames) does not toggle; tab-switch gaps are clipped', () => {
    const m = new PerfMonitor({ cores: 8 });
    let t = load(m, 0, 40, 1000);
    t = load(m, t, 16.7, 3000);
    m.sample(t + 5000, 5000);
    load(m, t + 5000, 16.7, 2000);
    expect(m.active).toBe(false);
  });

  it('low-end devices (≤ 4 cores, Chromebook) start in performance mode under auto', () => {
    expect(lowEndDevice({ cores: 4 })).toBe(true);
    expect(lowEndDevice({ cores: 8, ua: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)' })).toBe(true);
    expect(lowEndDevice({ cores: 8, ua: 'Mozilla/5.0 (Windows NT 10.0)' })).toBe(false);
    const m = new PerfMonitor({ cores: 2 });
    m.setMode('auto');
    expect(m.active).toBe(true);
    expect(m.reason).toBe('device');
    load(m, 0, 5, 30000);
    expect(m.active).toBe(true);
  });

  it('on / off are forced regardless of load', () => {
    const m = new PerfMonitor({ cores: 8 });
    m.setMode('on');
    load(m, 0, 5, 20000);
    expect(m.active).toBe(true);
    m.setMode('off');
    load(m, 0, 60, 20000);
    expect(m.active).toBe(false);
  });

  it('caps: 15 fps detection, 1 hand, DPR 1, gas ≤ 120, wave cell 8 px, 720p', () => {
    const c = perfCaps(true);
    expect(c.detectIntervalMs).toBeCloseTo(66.7, 0);
    expect(c.maxHands).toBe(1);
    expect(c.dprCap).toBe(1);
    expect(c.gasParticles).toBeLessThanOrEqual(120);
    expect(c.waveCellPx).toBe(8);
    expect(c.recordingPreset).toBe('720p');
    expect(perfCaps(false, 1).maxHands).toBe(1);
  });

  it('app under simulated load: auto mode applies the caps to the running app and the store', () => {
    settings.value = defaultSettings();
    const app = new App({ bus: new EventBus(), manual: true });
    let dpr = 0;
    const mon = setupPerf(app, () => dpr++);
    mon.setMode('auto');
    expect(app.detectIntervalMs).toBe(0);
    // Simulated load: 40 ms frames for 4 s.
    for (let i = 0; i < 100; i++) app.tick(40);
    expect(store.perfMode.value).toBe(true);
    expect(app.detectIntervalMs).toBeCloseTo(66.7, 0);
    expect(app.maxHands).toBe(1);
    expect(app.perf.dprCap).toBe(1);
    expect(dpr).toBe(1);
    // Settings 'off' forces it off.
    settings.value = { ...settings.value, performance: { mode: 'off' } };
    expect(store.perfMode.value).toBe(false);
    expect(app.maxHands).toBe(2);
  });
});
