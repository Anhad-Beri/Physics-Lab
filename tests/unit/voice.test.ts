import { describe, it, expect } from 'vitest';
import { normalizeSpoken, stripWakeWord, voiceCommand } from '../../src/voice/normalize';
import { speechCtor, VoiceSource, type RecognizerLike } from '../../src/voice/voiceSource';
import { parse } from '../../src/commands/parser';

describe('voice: number-word normalization (spec 05 §9)', () => {
  it.each([
    ['five kilogram box', '5 kg box'],
    ['add a two point five kilogram ball', 'add a 2.5 kg ball'],
    ['ramp at thirty degrees', 'ramp at 30 degrees'],
    ['twenty five newtons per metre spring', '25 N/m spring'],
    ['launch at eight meters per second', 'launch at 8 m/s'],
    ['three balls', '3 balls'],
    ['one hundred and twenty', '120'],
    ['a half kilogram ball', '0.5 kg ball'],
    ['two and a half metres', '2.5 m'],
    ['twelve volt battery', '12 V battery'],
    ['a ball', 'a ball'],
    ['set gravity to one point six', 'set gravity to 1.6'],
  ])('%s → %s', (spoken, typed) => {
    expect(normalizeSpoken(spoken)).toBe(typed);
  });

  it('normalized speech parses to the same commands as typed text', () => {
    const spoken = parse(normalizeSpoken('add a five kilogram box'));
    const typed = parse('add a 5 kg box');
    expect(spoken).toEqual(typed);
    expect(JSON.stringify(spoken)).toMatch(/"mass":5/);
    const ramp = parse(normalizeSpoken('add a ramp at thirty degrees'));
    expect(JSON.stringify(ramp)).toMatch(/"angle":30/);
  });
});

describe('voice: wake word and voice-only commands', () => {
  it('wake word is stripped; required → ignored without it', () => {
    expect(stripWakeWord('LiveLab add a ball', true)).toBe('add a ball');
    expect(stripWakeWord('live lab, pause', true)).toBe('pause');
    expect(stripWakeWord('hey life lab next', true)).toBe('next');
    expect(stripWakeWord('so the ball falls', true)).toBeNull();
    expect(stripWakeWord('add a ball', false)).toBe('add a ball');
  });

  it.each([
    ['next', 'next'],
    ['Previous.', 'prev'],
    ['pause', ':pause'],
    ['resume', ':resume'],
    ['slow motion', 'slowmo'],
    ['replay', 'replay'],
    ['undo', 'undo'],
    ['reset', 'reset'],
    ['start recording', 'recordStart'],
    ['stop recording', 'stop'],
    ['lock gestures', 'lock'],
    ['show forces', 'forces'],
    ['show graph', 'graph'],
    ['add a ball', null],
  ])('"%s" → %s', (text, cmd) => {
    expect(voiceCommand(text)).toBe(cmd);
  });
});

describe('voice source (Web Speech mocked)', () => {
  class FakeRec implements RecognizerLike {
    static last: FakeRec | null = null;
    continuous = false;
    interimResults = true;
    lang = '';
    onresult: RecognizerLike['onresult'] = null;
    onerror: RecognizerLike['onerror'] = null;
    onend: RecognizerLike['onend'] = null;
    starts = 0;
    constructor() {
      FakeRec.last = this;
    }
    start() {
      this.starts++;
    }
    stop() {}
    say(text: string, isFinal = true) {
      const res = Object.assign([{ transcript: text }], { isFinal });
      this.onresult?.({ resultIndex: 0, results: [res] });
    }
  }

  it('final results only; restarts after the browser ends; mic blocked stops it', () => {
    const v = new VoiceSource(FakeRec, 'en-GB');
    const heard: string[] = [];
    let fatal = '';
    v.onText = (t) => heard.push(t);
    v.onFatal = (e) => (fatal = e);
    expect(v.start()).toBe(true);
    const r = FakeRec.last!;
    expect(r.continuous).toBe(true);
    expect(r.interimResults).toBe(false);
    expect(r.lang).toBe('en-GB');
    r.say('add a ball', false);
    r.say(' add a ball ');
    expect(heard).toEqual(['add a ball']);
    r.onend?.();
    expect(r.starts).toBe(2);
    r.onerror?.({ error: 'not-allowed' });
    expect(fatal).toBe('not-allowed');
    expect(v.active).toBe(false);
    r.onend?.();
    expect(r.starts).toBe(2);
  });

  it('feature detection: unsupported → no source', () => {
    expect(speechCtor({})).toBeNull();
    expect(speechCtor({ webkitSpeechRecognition: FakeRec })).toBe(FakeRec);
    const v = new VoiceSource(null);
    expect(v.supported).toBe(false);
    expect(v.start()).toBe(false);
  });
});

describe('voice: heard phrase → action', () => {
  it('maps voice-only commands, normalizes the rest, honours the wake word', async () => {
    const { voiceAction } = await import('../../src/app/voiceSetup');
    expect(voiceAction('pause', false)).toEqual({ kind: 'command', command: ':pause', heard: 'pause' });
    expect(voiceAction('LiveLab next', true)).toEqual({ kind: 'command', command: 'next', heard: 'next' });
    expect(voiceAction('add a five kilogram box', false)).toEqual({
      kind: 'text',
      text: 'add a 5 kg box',
      heard: 'add a five kilogram box',
    });
    expect(voiceAction('and now the ball falls', true)).toEqual({ kind: 'ignore' });
  });
});

describe('voice source gives up after repeated errors', () => {
  it('3 errors in a row → stops and reports network', () => {
    let last: { onerror: RecognizerLike['onerror']; onend: RecognizerLike['onend']; starts: number } | null =
      null;
    class ErrRec {
      continuous = false;
      interimResults = false;
      lang = '';
      onresult: RecognizerLike['onresult'] = null;
      onerror: RecognizerLike['onerror'] = null;
      onend: RecognizerLike['onend'] = null;
      starts = 0;
      constructor() {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        last = this;
      }
      start() {
        this.starts++;
      }
      stop() {}
    }
    const v = new VoiceSource(ErrRec);
    let fatal = '';
    v.onFatal = (e) => (fatal = e);
    v.start();
    for (let i = 0; i < 3; i++) {
      last!.onerror?.({ error: 'network' });
      last!.onend?.();
    }
    expect(v.active).toBe(false);
    expect(fatal).toBe('network');
    expect(last!.starts).toBe(3);
  });
});
