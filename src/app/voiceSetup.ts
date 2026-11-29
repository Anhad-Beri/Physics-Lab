import { effect, signal } from '@preact/signals';
import { settings, updateSettings } from '../core/settings';
import { normalizeSpoken, stripWakeWord, voiceCommand } from '../voice/normalize';
import { speechCtor, VoiceSource, type RecognizerCtor } from '../voice/voiceSource';
import type { App } from './App';

/** What a heard phrase should do (pure, unit-tested). */
export type VoiceAction =
  | { kind: 'ignore' }
  | { kind: 'command'; command: string; heard: string }
  | { kind: 'text'; text: string; heard: string };

export function voiceAction(transcript: string, wakeRequired: boolean): VoiceAction {
  const rest = stripWakeWord(transcript, wakeRequired);
  if (!rest) return { kind: 'ignore' };
  const command = voiceCommand(rest);
  if (command) return { kind: 'command', command, heard: rest };
  return { kind: 'text', text: normalizeSpoken(rest), heard: rest };
}

/** HTML chip (never recorded): what was heard, shown for 2 s. */
export const voiceChip = signal<{ text: string; ok: boolean; id: number } | null>(null);
/** Toggle state for the 🎙 badge; null when Web Speech is unsupported (toggle hidden). */
export const voiceState = signal<{ supported: boolean; listening: boolean }>({
  supported: false,
  listening: false,
});

/** True while live captions own the speech recognizer (browsers run one at a time). */
export const voiceSuspended = signal(false);

/** A phrase heard by another recognizer (live captions) goes through voice commands when voice is on. */
export function voiceHeard(app: App, text: string): boolean {
  const v = settings.value.voice;
  return v.enabled ? handleHeard(app, text, v.wakeWord) : false;
}

let chipTimer: ReturnType<typeof setTimeout> | undefined;
function showChip(text: string, ok: boolean): void {
  voiceChip.value = { text, ok, id: (voiceChip.value?.id ?? 0) + 1 };
  clearTimeout(chipTimer);
  chipTimer = setTimeout(() => (voiceChip.value = null), 2000);
}

/** Runs one heard phrase. Returns true when it did something. */
export function handleHeard(app: App, transcript: string, wakeRequired: boolean): boolean {
  const a = voiceAction(transcript, wakeRequired);
  if (a.kind === 'ignore') return false;
  let ok: boolean;
  if (a.kind === 'command') {
    if (a.command === ':pause') {
      if (!app.clock.paused) app.pause();
      ok = true;
    } else if (a.command === ':resume') {
      if (app.clock.paused) app.resume();
      ok = true;
    } else ok = app.commands.has(a.command) && app.commands.run(a.command);
  } else ok = app.runText(a.text);
  showChip(ok ? `🎙 “${a.heard}”` : '🎙 Didn’t catch that', ok);
  app.bus.emit('voice:heard', { text: a.heard, ok });
  return ok;
}

/** Voice commands (spec 05 §9): the 🎙 toggle follows settings.voice.enabled. */
export function setupVoice(app: App, Ctor: RecognizerCtor | null = speechCtor()): VoiceSource {
  const src = new VoiceSource(Ctor, settings.value.voice.language);
  src.onText = (t) => handleHeard(app, t, settings.value.voice.wakeWord);
  src.onFatal = (err) => {
    updateSettings('voice', { enabled: false });
    app.toast(
      err === 'not-allowed' || err === 'service-not-allowed'
        ? '🎙 Microphone blocked for voice commands'
        : err === 'network'
          ? '🎙 Speech recognition is unavailable (it needs the internet in this browser)'
          : '🎙 No microphone for voice commands',
      'warn',
    );
  };
  voiceState.value = { supported: src.supported, listening: false };
  app.commands.register({
    name: 'voice',
    label: 'Voice commands',
    run: () => {
      if (!src.supported) {
        app.toast('🎙 Voice commands are not supported in this browser', 'info');
        return;
      }
      updateSettings('voice', { enabled: !settings.value.voice.enabled });
    },
  });
  effect(() => {
    const v = settings.value.voice;
    src.setLang(v.language);
    if (v.enabled && src.supported && !voiceSuspended.value) src.start();
    else src.stop();
    voiceState.value = {
      supported: src.supported,
      listening: src.active || (v.enabled && voiceSuspended.value),
    };
  });
  return src;
}
