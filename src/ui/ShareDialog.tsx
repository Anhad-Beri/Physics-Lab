import type { App } from '../app/App';
import { shareUi } from '../app/shareSetup';
import { downloadBlob } from './ReviewDialog';
import { classroomShareUrl } from '../live/share';

/** 🔗 Share with students (spec 08 §3). The link carries the lesson itself: nothing is uploaded. */
export function ShareDialog({ app }: { app: App }) {
  const s = shareUi.value;
  if (!s.open) return null;
  const close = () => (shareUi.value = { ...s, open: false });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.url);
      app.toast('🔗 Link copied', 'success');
    } catch {
      app.toast('Copy failed: select the link and copy it', 'warn');
    }
  };
  const downloadFile = async () => {
    const f = await app.lessons?.exportFile();
    if (f) downloadBlob(f.blob, f.name);
  };
  return (
    <div class="dialog-backdrop">
      <div class="dialog share" role="dialog" aria-modal="true" aria-label="Share with students">
        <header class="dialog-head">
          <h2>🔗 Share "{s.title}"</h2>
          <button type="button" onClick={close} aria-label="Close share">
            ✕
          </button>
        </header>
        {s.tooLong ? (
          <p data-testid="share-too-long">
            This lesson is too big for a link (it has images or many scenes). Send students the lesson file
            instead: they open it on the LiveLab student page.
          </p>
        ) : (
          <>
            <p class="muted small">
              Students open this link to play with the lesson themselves (speaker notes are left out). The
              lesson is inside the link: nothing is uploaded.
            </p>
            <input
              type="text"
              readOnly
              value={s.url}
              aria-label="Student link"
              data-testid="share-url"
              onFocus={(e) => e.currentTarget.select()}
            />
          </>
        )}
        <footer class="dialog-foot">
          <button type="button" onClick={() => void downloadFile()}>
            ⬇ Download .livelab for students
          </button>
          <span class="spacer" />
          {!s.tooLong && (
            <>
              <a
                class="button"
                href={classroomShareUrl(s.url)}
                target="_blank"
                rel="noopener noreferrer"
                title="Opens Google Classroom's share page with this link (you sign in there)"
              >
                Share to Classroom
              </a>
              <a class="button" href={s.url} target="_blank" rel="noopener">
                Open
              </a>
              <button type="button" class="primary" onClick={() => void copy()}>
                Copy link
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
