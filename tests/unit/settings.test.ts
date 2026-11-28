import { describe, it, expect, beforeEach } from 'vitest';

// Minimal localStorage for node.
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
} as Storage;

const S = await import('../../src/core/settings');

beforeEach(() => {
  mem.clear();
  S.reloadSettings();
});

describe('settings store (spec 09 §1)', () => {
  it('defaults match the spec table', () => {
    const d = S.defaultSettings();
    expect(d.hands.pinchOn).toBe(0.28);
    expect(d.hands.holdMultiplier).toBe(1);
    expect(d.hands.gestures.flick).toBe(false);
    expect(d.hands.gestures.fist).toBe(true);
    expect(d.hands.maxHands).toBe(2);
    expect(d.display.theme).toBe('dark');
    expect(d.display.cursorStyle).toBe('ring');
    expect(d.display.sigFigs).toBe(3);
    expect(d.physics.gravity).toBe('Earth');
    expect(d.physics.replaySeconds).toBe(4);
    expect(d.recording.preset).toBe('720p');
    expect(d.recording.countdown).toBe(3);
    expect(d.voice.language).toBe('en-US');
    expect(d.integrations.model).toBe('claude-sonnet-5-5');
    expect(d.performance.mode).toBe('auto');
  });

  it('updates persist and reload', () => {
    S.updateSettings('display', { bigText: true, theme: 'chalkboard' });
    expect(JSON.parse(mem.get(S.SETTINGS_KEY)!).display.bigText).toBe(true);
    S.settings.value = S.defaultSettings();
    expect(S.reloadSettings().display.theme).toBe('chalkboard');
  });

  it('out-of-range values are rejected field by field', () => {
    const s = S.parseSettings({
      hands: { pinchOn: 5, smoothing: 'high' },
      display: { sigFigs: 'x', bigText: true },
    });
    expect(s.hands.pinchOn).toBe(0.28);
    expect(s.hands.smoothing).toBe('high');
    expect(s.display.sigFigs).toBe(3);
    expect(s.display.bigText).toBe(true);
  });

  it('garbage in storage falls back to defaults', () => {
    mem.set(S.SETTINGS_KEY, '{not json');
    expect(S.reloadSettings()).toEqual(S.defaultSettings());
  });

  it('reset one tab keeps the others', () => {
    S.updateSettings('hands', { pinchOn: 0.33 });
    S.updateSettings('display', { bigText: true });
    S.resetGroup('hands');
    expect(S.settings.value.hands.pinchOn).toBe(0.28);
    expect(S.settings.value.display.bigText).toBe(true);
  });

  it('export hides the API key; import keeps the current key when the file has none', () => {
    S.updateSettings('integrations', { anthropicKey: 'sk-ant-secret' });
    const json = S.exportSettings();
    expect(json).not.toContain('sk-ant-secret');
    S.updateSettings('integrations', { anthropicKey: 'sk-ant-other' });
    S.importSettings(json);
    expect(S.settings.value.integrations.anthropicKey).toBe('sk-ant-other');
    expect(S.exportSettings(true)).toContain('sk-ant-other');
  });
});
