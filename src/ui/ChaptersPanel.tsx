import type { App } from '../app/App';
import { takeLog } from '../app/eventLogSetup';
import { takeCaptions } from '../app/captionsSetup';
import { toSrt, toVtt } from '../recording/captions';
import { chaptersToVtt, chaptersToYouTube } from '../recording/chapters';
import { downloadBlob } from './ReviewDialog';

/** Auto chapters for the take (spec 06 §5): YouTube description text + WebVTT download. */
export function ChaptersPanel({ app, base }: { app: App; base: string }) {
  const log = takeLog.value;
  const cues = takeCaptions.value;
  if (!log || log.chapters.length === 0) return null;
  const text = chaptersToYouTube(log.chapters);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      app.toast('📋 Chapters copied: paste them into the YouTube description', 'success');
    } catch {
      app.toast('Could not copy: select the text and copy it', 'warn');
    }
  };
  return (
    <details class="chapters-panel" open={log.chapters.length > 1}>
      <summary>
        📑 Chapters ({log.chapters.length}){cues?.length ? ' & captions' : ''}
        {log.chapters.length < 3 ? ' · YouTube shows chapters from 3 up' : ''}
      </summary>
      <textarea
        readonly
        rows={Math.min(8, log.chapters.length + 1)}
        aria-label="YouTube chapters"
        value={text}
      />
      <div class="row">
        <button type="button" onClick={() => void copy()}>
          📋 Copy for YouTube
        </button>
        <button
          type="button"
          onClick={() =>
            downloadBlob(
              new Blob([chaptersToVtt(log.chapters)], { type: 'text/vtt' }),
              `${base}.chapters.vtt`,
            )
          }
        >
          ⬇ Chapters .vtt
        </button>
        {cues && cues.length > 0 && (
          <>
            <button
              type="button"
              onClick={() =>
                downloadBlob(new Blob([toSrt(cues)], { type: 'application/x-subrip' }), `${base}.srt`)
              }
            >
              ⬇ Captions .srt
            </button>
            <button
              type="button"
              onClick={() => downloadBlob(new Blob([toVtt(cues)], { type: 'text/vtt' }), `${base}.vtt`)}
            >
              ⬇ Captions .vtt
            </button>
          </>
        )}
      </div>
      {cues && (
        <p class="muted small" data-testid="caption-count">
          {cues.length ? `${cues.length} caption cues` : 'No speech was captioned in this take.'}
        </p>
      )}
    </details>
  );
}
