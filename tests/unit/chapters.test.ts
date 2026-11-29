import { describe, it, expect } from 'vitest';
import {
  buildChapters,
  chaptersToVtt,
  chaptersToYouTube,
  vttTime,
  ytTime,
} from '../../src/recording/chapters';
import { EventLog, type TakeEvent } from '../../src/recording/eventLog';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { setupRecorder } from '../../src/app/recorderSetup';
import { setupEventLog, takeLog } from '../../src/app/eventLogSetup';

const ev = (t: number, type: TakeEvent['type'], data: Record<string, unknown> = {}): TakeEvent => ({
  t,
  type,
  data,
});

describe('auto chapters (spec 06 §5)', () => {
  it('one chapter per scene change, first at 0:00 with the starting scene', () => {
    const ch = buildChapters(
      [
        ev(0, 'start', { title: 'Intro' }),
        ev(72_000, 'scene', { title: 'Free fall' }),
        ev(150_000, 'scene', { title: 'Ramps' }),
      ],
      200_000,
    );
    expect(ch).toEqual([
      { start: 0, end: 72_000, title: 'Intro' },
      { start: 72_000, end: 150_000, title: 'Free fall' },
      { start: 150_000, end: 200_000, title: 'Ramps' },
    ]);
    expect(chaptersToYouTube(ch)).toBe('0:00 Intro\n1:12 Free fall\n2:30 Ramps\n');
  });

  it('chapters shorter than 10 s merge into a neighbour (keeping the longer title)', () => {
    const ch = buildChapters(
      [
        ev(0, 'start', { title: 'Intro' }),
        ev(4_000, 'scene', { title: 'Oops' }),
        ev(30_000, 'scene', { title: 'Free fall' }),
        ev(33_000, 'scene', { title: 'Skipped' }),
        ev(90_000, 'scene', { title: 'Ramps' }),
        ev(95_000, 'scene', { title: 'Too short at the end' }),
      ],
      100_000,
    );
    // Intro (4 s) merges into Oops (26 s); Free fall (3 s) into Skipped (57 s); Ramps and the 5 s tail tie (earlier wins).
    expect(ch.map((c) => [ytTime(c.start), c.title])).toEqual([
      ['0:00', 'Oops'],
      ['0:30', 'Skipped'],
      ['1:30', 'Ramps'],
    ]);
    for (const c of ch) expect(c.end - c.start).toBeGreaterThanOrEqual(10_000);
    expect(ch[ch.length - 1].end).toBe(100_000);
  });

  it('going back to a scene, repeated scenes and same-instant events', () => {
    const ch = buildChapters(
      [
        ev(0, 'start', { title: 'A' }),
        ev(20_000, 'scene', { title: 'A' }),
        ev(40_000, 'scene', { title: 'B' }),
        ev(40_000, 'scene', { title: 'C' }),
        ev(80_000, 'scene', { title: 'C' }),
      ],
      120_000,
    );
    expect(ch).toEqual([
      { start: 0, end: 40_000, title: 'A' },
      { start: 40_000, end: 120_000, title: 'C' },
    ]);
  });

  it('a take with no scene changes is one chapter; no title → Intro; short takes still start at 0', () => {
    expect(buildChapters([], 5_000)).toEqual([{ start: 0, end: 5_000, title: 'Intro' }]);
    expect(buildChapters([ev(0, 'start', { title: 'Pendulums' })], 3_000)[0].title).toBe('Pendulums');
    const ch = buildChapters([ev(0, 'start', { title: 'A' }), ev(3_000, 'scene', { title: 'B' })], 8_000);
    expect(ch).toEqual([{ start: 0, end: 8_000, title: 'B' }]);
  });

  it('optional predict-card sub-chapters; events after the end are ignored', () => {
    const events = [
      ev(0, 'start', { title: 'Falling' }),
      ev(30_000, 'card', { question: 'Which lands first?' }),
      ev(70_000, 'scene', { title: 'Ramps' }),
      ev(130_000, 'scene', { title: 'After the end' }),
    ];
    expect(buildChapters(events, 120_000).map((c) => c.title)).toEqual(['Falling', 'Ramps']);
    expect(buildChapters(events, 120_000, { cards: true }).map((c) => c.title)).toEqual([
      'Falling',
      '🤔 Which lands first?',
      'Ramps',
    ]);
  });

  it('time formats and WebVTT chapters', () => {
    expect(ytTime(0)).toBe('0:00');
    expect(ytTime(59_999)).toBe('0:59');
    expect(ytTime(3_723_000)).toBe('1:02:03');
    expect(vttTime(72_345)).toBe('00:01:12.345');
    expect(vttTime(3_723_004)).toBe('01:02:03.004');
    const vtt = chaptersToVtt([
      { start: 0, end: 72_000, title: 'Intro' },
      { start: 72_000, end: 90_500, title: 'Free fall --> ramps' },
    ]);
    expect(vtt).toBe(
      'WEBVTT\n\n1\n00:00:00.000 --> 00:01:12.000\nIntro\n\n2\n00:01:12.000 --> 00:01:30.500\nFree fall → ramps\n',
    );
  });
});

describe('event log', () => {
  it('stays sorted and never goes below 0', () => {
    let now = 5_000;
    const log = new EventLog(() => now);
    log.push('scene', { title: 'B' });
    log.push('release', {}, 2_000);
    log.push('step', {}, -50);
    now = 9_000;
    log.push('replay');
    expect(log.events.map((e) => [e.t, e.type])).toEqual([
      [0, 'step'],
      [2_000, 'release'],
      [5_000, 'scene'],
      [9_000, 'replay'],
    ]);
  });

  it('logs only while recording, in recording time, and builds chapters on stop', async () => {
    const app = new App({ bus: new EventBus(), manual: true });
    let now = 0;
    const rec = setupRecorder(app);
    // Drive the recorder clock by hand.
    (rec as unknown as { deps: { now: () => number } }).deps.now = () => now;
    setupEventLog(app);
    app.bus.emit('release', { ids: ['x'] }); // not recording: ignored
    rec.begin({ preset: '720p', layout: 'full', captions: false, countdown: 0 });
    expect(rec.state).toBe('recording');
    now = 1_000;
    app.bus.emit('release', { ids: ['a'] });
    now = 15_000;
    app.bus.emit('scene:change', { index: 1, id: 's2' });
    rec.pause();
    now = 60_000; // paused for 45 s
    app.bus.emit('step:advance', { index: 0, label: 'Predict' });
    rec.resume();
    now = 70_000;
    app.bus.emit('replay:start', {});
    await rec.stop();
    const log = takeLog.value!;
    expect(log.events.map((e) => [e.t, e.type])).toEqual([
      [0, 'start'],
      [1_000, 'release'],
      [15_000, 'scene'],
      [15_000, 'step'],
      [25_000, 'replay'],
    ]);
    expect(log.durationMs).toBe(25_000);
    expect(log.chapters.length).toBeGreaterThanOrEqual(1);
    expect(log.chapters[0].start).toBe(0);
  });
});
