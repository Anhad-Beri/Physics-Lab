import { describe, it, expect, beforeEach } from 'vitest';
import { Recorder, type RecordOptions, type RecordPipeline } from '../../src/recording/recorder';
import type { RecorderState } from '../../src/core/store';

let t = 0;
let timers: { at: number; fn: () => void; id: number }[] = [];
let nextId = 1;
const advance = async (ms: number) => {
  const end = t + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at);
    const n = timers[0];
    if (!n || n.at > end) break;
    timers.shift();
    t = n.at;
    n.fn();
    await Promise.resolve();
  }
  t = end;
  await Promise.resolve();
};

class SpyPipe implements RecordPipeline {
  log: string[] = [];
  fail = false;
  async start() {
    this.log.push('start');
    if (this.fail) throw new Error('no encoder');
  }
  pause() {
    this.log.push('pause');
  }
  resume() {
    this.log.push('resume');
  }
  async stop() {
    this.log.push('stop');
    return { blob: new Blob([new Uint8Array(1234)]), mime: 'video/mp4' };
  }
  abort() {
    this.log.push('abort');
  }
}

const OPTS: RecordOptions = { preset: '720p', layout: 'full', captions: false, countdown: 3 };
let pipe: SpyPipe;
let rec: Recorder;
let states: RecorderState[];
let counts: number[];
beforeEach(() => {
  t = 0;
  timers = [];
  pipe = new SpyPipe();
  rec = new Recorder({
    pipeline: () => pipe,
    now: () => t,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.push({ at: t + ms, fn, id });
      return id;
    },
    clearTimer: (id) => (timers = timers.filter((x) => x.id !== id)),
  });
  states = [];
  counts = [];
  rec.onState = (s) => states.push(s);
  rec.onCountdown = (n) => counts.push(n);
});

describe('recorder state machine (spec 06 §1)', () => {
  it('idle → preflight → countdown 3-2-1 → recording → finalizing → review → idle', async () => {
    expect(rec.preflight()).toBe(true);
    rec.begin(OPTS);
    expect(rec.state).toBe('countdown');
    await advance(2000);
    expect(rec.state).toBe('countdown');
    expect(pipe.log).toEqual([]);
    await advance(1000);
    expect(rec.state).toBe('recording');
    expect(counts).toEqual([3, 2, 1, 0]);
    expect(pipe.log).toEqual(['start']);
    await advance(4000);
    const r = await rec.stop();
    expect(states).toEqual(['preflight', 'countdown', 'recording', 'finalizing', 'review']);
    expect(r).toMatchObject({ durationMs: 4000, size: 1234, mime: 'video/mp4' });
    rec.close();
    expect(rec.state).toBe('idle');
  });

  it('countdown 0 starts immediately; countdown 5 takes 5 s', async () => {
    rec.begin({ ...OPTS, countdown: 0 });
    expect(rec.state).toBe('recording');
    await rec.stop();
    rec.close();
    rec.begin({ ...OPTS, countdown: 5 });
    await advance(4900);
    expect(rec.state).toBe('countdown');
    await advance(200);
    expect(rec.state).toBe('recording');
  });

  it('paused time is excluded from the duration; pause/resume reach the pipeline', async () => {
    rec.begin({ ...OPTS, countdown: 0 });
    await advance(3000);
    expect(rec.pause()).toBe(true);
    expect(rec.state).toBe('paused');
    await advance(10000);
    expect(rec.elapsedMs).toBe(3000);
    expect(rec.resume()).toBe(true);
    await advance(2000);
    expect(rec.togglePause()).toBe(true);
    await advance(5000);
    rec.togglePause();
    await advance(500);
    expect(rec.elapsedMs).toBe(5500);
    const r = await rec.stop();
    expect(r!.durationMs).toBe(5500);
    expect(pipe.log).toEqual(['start', 'pause', 'resume', 'pause', 'resume', 'stop']);
  });

  it('stopping while paused works and excludes the pause', async () => {
    rec.begin({ ...OPTS, countdown: 0 });
    await advance(1000);
    rec.pause();
    await advance(60000);
    expect((await rec.stop())!.durationMs).toBe(1000);
  });

  it('cancel the countdown → idle, encoder never started', async () => {
    rec.begin(OPTS);
    await advance(1500);
    rec.cancelCountdown();
    expect(rec.state).toBe('idle');
    await advance(5000);
    expect(rec.state).toBe('idle');
    expect(pipe.log).toEqual([]);
    expect(counts.at(-1)).toBe(0);
  });

  it('invalid transitions are refused', async () => {
    expect(rec.pause()).toBe(false);
    expect(rec.resume()).toBe(false);
    expect(await rec.stop()).toBeNull();
    rec.begin({ ...OPTS, countdown: 0 });
    expect(rec.begin(OPTS)).toBe(false);
    expect(rec.preflight()).toBe(false);
    expect(rec.can('review')).toBe(false);
  });

  it('toggle action: start / stop / cancel by state', async () => {
    expect(rec.toggleAction()).toBe('start');
    rec.begin(OPTS);
    expect(rec.toggleAction()).toBe('cancel');
    await advance(3000);
    expect(rec.toggleAction()).toBe('stop');
    rec.pause();
    expect(rec.toggleAction()).toBe('stop');
    await rec.stop();
    expect(rec.toggleAction()).toBe('start');
  });

  it('discard (re-record) aborts the pipeline; encoder start failure → idle with error', async () => {
    rec.begin({ ...OPTS, countdown: 0 });
    rec.discard();
    expect(rec.state).toBe('idle');
    expect(pipe.log).toContain('abort');
    pipe = new SpyPipe();
    pipe.fail = true;
    rec.begin({ ...OPTS, countdown: 0 });
    await advance(10);
    expect(rec.state).toBe('idle');
    expect(rec.error).toBe('no encoder');
  });
});
