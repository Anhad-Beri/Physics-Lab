import { voiceChip } from '../app/voiceSetup';

/** What voice recognition heard, for 2 s (HTML: never recorded). */
export function VoiceChip() {
  const c = voiceChip.value;
  if (!c) return null;
  return (
    <div key={c.id} class={`panel voice-chip${c.ok ? '' : ' miss'}`} role="status" aria-live="polite">
      {c.text}
    </div>
  );
}
