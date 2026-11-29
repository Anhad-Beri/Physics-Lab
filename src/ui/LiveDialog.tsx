import type { App } from '../app/App';
import { liveUi } from '../app/liveSetup';

/** 🔴 Go live to students (spec 08 §4): join code, link, QR, student count. HTML only. */
export function LiveDialog({ app }: { app: App }) {
  const s = liveUi.value;
  if (!s.open) return null;
  const close = () => (liveUi.value = { ...s, open: false });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.url);
      app.toast('🔗 Link copied', 'success');
    } catch {
      app.toast('Copy failed: select the link and copy it', 'warn');
    }
  };
  return (
    <div class="dialog-backdrop">
      <div class="dialog live" role="dialog" aria-modal="true" aria-label="Live class">
        <header class="dialog-head">
          <h2>🔴 Live class</h2>
          <button type="button" onClick={close} aria-label="Close live class">
            ✕
          </button>
        </header>
        {s.status === 'starting' && <p>Starting…</p>}
        {s.status === 'error' && (
          <p class="help-note">
            Couldn't go live ({s.error}). Check the network, or set a PeerJS server in Settings → Live.
          </p>
        )}
        {s.status === 'live' && (
          <div class="live-body">
            {s.qr && <img src={s.qr} width={200} height={200} alt="QR code for the live class link" />}
            <div>
              <p>
                Students open <strong>student.html</strong> and enter the code
              </p>
              <p class="live-code" data-testid="live-code">
                {s.code}
              </p>
              <input
                type="text"
                readOnly
                value={s.url}
                aria-label="Live class link"
                data-testid="live-url"
                onFocus={(e) => e.currentTarget.select()}
              />
              <p data-testid="live-count">
                {s.count} student{s.count === 1 ? '' : 's'} watching
              </p>
              <p class="muted small">
                Students see the stage (things, chalk, laser, captions, cards) and vote on cards. Your notes,
                panels and camera are not sent.
              </p>
            </div>
          </div>
        )}
        <footer class="dialog-foot">
          <button type="button" onClick={() => app.commands.run('goLiveStop')}>
            ■ End live class
          </button>
          <span class="spacer" />
          {s.status === 'live' && (
            <button type="button" class="primary" onClick={() => void copy()}>
              Copy link
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
