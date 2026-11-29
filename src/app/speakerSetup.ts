import { Tone } from '../audio/tone';
import type { App } from './App';

/**
 * Plays the first audible, visible speaker's tone (spec 01 §5.6). Silent while paused, while the
 * tab is hidden, and when no speaker asks for sound.
 */
export function setupSpeaker(app: App): Tone {
  const tone = new Tone();
  app.hooks.audio.push(() => {
    const s = app.lab.things.find((t) => t.type === 'speaker' && !t.hidden && t.data.audible === true);
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (!s || app.clock.paused || hidden) {
      if (tone.playing) tone.set(false, 0, 0);
      return;
    }
    tone.set(true, Number(s.data.f), Number(s.data.volume));
  });
  return tone;
}
