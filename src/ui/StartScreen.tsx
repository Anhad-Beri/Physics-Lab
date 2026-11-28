import { useState } from 'preact/hooks';
import { store } from '../core/store';
import { startCameraMode } from '../app/cameraMode';
import type { App } from '../app/App';

/** First screen: choose camera (hands) or mouse mode. Camera failures fall back to mouse. */
export function StartScreen({ app }: { app: App }) {
  const [busy, setBusy] = useState(false);
  if (store.inputMode.value !== 'none') return null;
  return (
    <div class="start-screen" role="dialog" aria-modal="true" aria-labelledby="start-title">
      <div class="start-card panel">
        <h1 id="start-title">LiveLab</h1>
        <p class="muted">
          Teach physics with your hands. Nothing leaves this device unless you export or share.
        </p>
        <div class="start-actions">
          <button
            type="button"
            class="btn primary big"
            disabled={busy}
            autofocus
            onClick={async () => {
              setBusy(true);
              await startCameraMode(app);
              setBusy(false);
            }}
          >
            {busy ? '⏳ Starting camera…' : '📷 Use camera + hands'}
          </button>
          <button
            type="button"
            class="btn big"
            disabled={busy}
            onClick={() => (store.inputMode.value = 'mouse')}
          >
            🖱 Mouse &amp; keyboard
          </button>
        </div>
      </div>
    </div>
  );
}
