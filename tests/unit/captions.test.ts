import { describe, it, expect } from 'vitest';
import {
  CaptionCollector,
  shiftCues,
  splitCue,
  srtTime,
  toSrt,
  toVtt,
  vttCueTime,
  wrapLines,
  MAX_CHARS,
  type Cue,
} from '../../src/recording/captions';
import { LiveCaptions } from '../../src/recording/liveCaptions';
import type { RecognizerLike } from '../../src/voice/voiceSource';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { setupRecorder } from '../../src/app/recorderSetup';
import { setupCaptions, takeCaptions } from '../../src/app/captionsSetup';
import { updateSettings } from '../../src/core/settings';

class FakeRec implements RecognizerLike {
  static last: FakeRec | null = null;
  continuous = false;
  interimResults = false;
  lang = '';
  onresult: RecognizerLike['onresult'] = null;
  onerror: RecognizerLike['onerror'] = null;
  onend: RecognizerLike['onend'] = null;
  running = false;
  constructor() {
    FakeRec.last = this;
  }
  start() {
    this.running = true;
  }
  stop() {
    this.running = false;
  }
  say(text: string, isFinal: boolean) {
    const res = Object.assign([{ transcript: text }], { isFinal });
    this.onresult?.({ resultIndex: 0, results: [res] });
  }
}

describe('SRT / VTT formatting (spec 06 §5)', () => {
  const cues: Cue[] = [
    { start: 1_000, end: 3_500, text: 'Watch the ball fall.' },
    { start: 3_725_004, end: 3_727_000, text: 'Two lines\nof text --> here' },
  ];

  it('timestamps', () => {
    expect(srtTime(0)).toBe('00:00:00,000');
    expect(srtTime(3_725_004)).toBe('01:02:05,004');
    expect(vttCueTime(61_250)).toBe('00:01:01.250');
    expect(srtTime(-20)).toBe('00:00:00,000');
  });

  it('SRT: numbered cues, comma ms, blank lines between', () => {
    expect(toSrt(cues)).toBe(
      '1\n00:00:01,000 --> 00:00:03,500\nWatch the ball fall.\n\n2\n01:02:05,004 --> 01:02:07,000\nTwo lines\nof text --> here\n',
    );
    expect(toSrt([])).toBe('');
  });

  it('VTT: header, dot ms, arrow escaped in text', () => {
    expect(toVtt(cues)).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:03.500\nWatch the ball fall.\n\n01:02:05.004 --> 01:02:07.000\nTwo lines\nof text → here\n',
    );
    expect(toVtt([])).toBe('WEBVTT\n\n');
  });

  it('wraps at 42 characters on word boundaries', () => {
    const lines = wrapLines(
      'The ball speeds up by nine point eight metres per second every single second it falls',
    );
    expect(lines.every((l) => l.length <= MAX_CHARS)).toBe(true);
    expect(lines.join(' ')).toBe(
      'The ball speeds up by nine point eight metres per second every single second it falls',
    );
    expect(wrapLines('x'.repeat(100)).map((l) => l.length)).toEqual([42, 42, 16]);
    expect(wrapLines('   ')).toEqual([]);
  });

  it('long cues split into ≤ 2 lines × 42 chars, timed by their share of the text', () => {
    const text =
      'Now I am going to release both boxes at exactly the same time and I want you to watch which one lands first on the floor';
    const parts = splitCue({ start: 10_000, end: 20_000, text });
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      const ls = p.text.split('\n');
      expect(ls.length).toBeLessThanOrEqual(2);
      for (const l of ls) expect(l.length).toBeLessThanOrEqual(42);
    }
    expect(parts[0].start).toBe(10_000);
    expect(parts[parts.length - 1].end).toBe(20_000);
    for (let i = 1; i < parts.length; i++) expect(parts[i].start).toBe(parts[i - 1].end);
    expect(parts.map((p) => p.text.replace(/\n/g, ' ')).join(' ')).toBe(text);
  });

  it('shifting cues for a trim', () => {
    const s = shiftCues(cues, -2_000, 3_726_000);
    expect(s[0]).toEqual({ start: 0, end: 1_500, text: cues[0].text });
    expect(s[1].end).toBe(3_725_000);
    expect(shiftCues(cues, -4_000)).toHaveLength(1);
  });
});

describe('caption cues from recognizer results', () => {
  it('start = first interim of the phrase, end = final; no overlap; held 3 s for burn-in', () => {
    const c = new CaptionCollector();
    c.interim('watch', 1_000);
    c.interim('watch the ball', 1_600);
    expect(c.textAt(1_700)).toBe('watch the ball');
    c.final('Watch the ball.', 2_400);
    c.final('It falls.', 2_500); // no interim: estimated start, but never before the last cue ends
    expect(c.list).toEqual([
      { start: 1_000, end: 2_400, text: 'Watch the ball.' },
      { start: 2_400, end: 3_100, text: 'It falls.' },
    ]);
    expect(c.textAt(5_000)).toBe('It falls.');
    expect(c.textAt(5_600)).toBe('');
  });
});

describe('live captions during a take (Web Speech mocked)', () => {
  it('runs only while recording with captions on, ignores paused speech, keeps cues for review', async () => {
    updateSettings('recording', { burnInCaptions: true });
    const app = new App({ bus: new EventBus(), manual: true });
    let now = 0;
    const rec = setupRecorder(app);
    (rec as unknown as { deps: { now: () => number } }).deps.now = () => now;
    const cap = setupCaptions(app, FakeRec);
    expect(cap.supported).toBe(true);
    rec.begin({ preset: '720p', layout: 'full', captions: true, countdown: 0 });
    const r = FakeRec.last!;
    expect(r.running).toBe(true);
    expect(r.interimResults).toBe(true);
    now = 1_000;
    r.say('hello', false);
    now = 2_000;
    r.say('hello class', true);
    // The burn-in layer is drawn while recording.
    expect(app.renderer.layerNames).toContain('liveCaptions');
    rec.pause();
    now = 9_000;
    r.say('this should not be captioned', true);
    rec.resume();
    now = 10_000;
    r.say('today: gravity', true);
    await rec.stop();
    expect(r.running).toBe(false);
    expect(takeCaptions.value!.map((c) => c.text)).toEqual(['hello class', 'today: gravity']);
    expect(takeCaptions.value![0]).toMatchObject({ start: 1_000, end: 2_000 });
    updateSettings('recording', { burnInCaptions: false });
  });

  it('captions off → no recognizer; unsupported → nothing happens', async () => {
    FakeRec.last = null;
    const app = new App({ bus: new EventBus(), manual: true });
    const rec = setupRecorder(app);
    setupCaptions(app, FakeRec);
    rec.begin({ preset: '720p', layout: 'full', captions: false, countdown: 0 });
    expect(FakeRec.last).toBeNull();
    await rec.stop();
    const lc = new LiveCaptions(null, () => 0);
    expect(lc.start()).toBe(false);
  });
});
