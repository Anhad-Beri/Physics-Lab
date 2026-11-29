import { useEffect } from 'preact/hooks';
import type { App } from '../app/App';
import { phoneUi } from '../app/phoneSetup';

/** "📱 Phone remote" (spec 08 §2): QR code + link. HTML only, never recorded. */
export function PhoneRemoteDialog({ app }: { app: App }) {
  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (!phoneUi.value.open) return false;
      phoneUi.value = { ...phoneUi.value, open: false };
      return true;
    });
  }, [app]);
  const s = phoneUi.value;
  if (!s.open) return null;
  const close = () => (phoneUi.value = { ...phoneUi.value, open: false });
  return (
    <div class="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="dialog phone-remote" role="dialog" aria-modal="true" aria-label="Phone remote">
        <header class="dialog-head">
          <h2>📱 Phone remote</h2>
          <button type="button" onClick={close} aria-label="Close phone remote">
            ✕
          </button>
        </header>
        <p>Scan with your phone's camera to get Next, Release, Pause and your notes in your hand.</p>
        {s.status === 'starting' && <p role="status">Connecting to the broker…</p>}
        {s.status === 'error' && (
          <p role="alert">
            Couldn't reach the connection broker ({s.error}). Check the network, or set a broker URL in
            Settings → Live.
          </p>
        )}
        {s.status === 'ready' && (
          <>
            {s.qr ? (
              <img class="phone-qr" src={s.qr} width={240} height={240} alt="QR code for the phone remote" />
            ) : null}
            <p class="phone-link">
              <a href={s.url} target="_blank" rel="noopener" data-testid="phone-url">
                {s.url}
              </a>
            </p>
            <p role="status" data-testid="phone-count">
              {s.count ? `✅ ${s.count} phone${s.count > 1 ? 's' : ''} connected` : 'Waiting for your phone…'}
            </p>
          </>
        )}
        <footer class="dialog-foot">
          <small>Commands go straight from your phone to this tab (peer to peer). Nothing is uploaded.</small>
          {s.status !== 'off' && (
            <button type="button" onClick={() => app.commands.run('phoneRemoteStop')}>
              Disconnect
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
