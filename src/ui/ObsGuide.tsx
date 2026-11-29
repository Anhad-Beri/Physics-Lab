import { useEffect } from 'preact/hooks';
import type { App } from '../app/App';
import { obsGuideOpen, outputWindowOpen } from '../app/outputWindow';

type PicKind = 'obs' | 'source' | 'vcam' | 'zoom';

function box(x: number, y: number, w: number, h: number, fill = '#1b2233') {
  return <rect x={x} y={y} width={w} height={h} rx={4} fill={fill} stroke="#4a5568" />;
}

/** Simple drawn "screenshots" for each step (no real screenshots: nothing to go stale). */
function Pic({ kind }: { kind: PicKind }) {
  return (
    <svg viewBox="0 0 160 90" width="160" height="90" aria-hidden="true" class="obs-pic">
      {box(1, 1, 158, 88, '#0f1420')}
      {kind === 'obs' && (
        <>
          {box(10, 10, 140, 50)}
          <text x="80" y="40" fill="#7cf0c5" font-size="14" text-anchor="middle">
            OBS
          </text>
          {box(10, 66, 66, 16)}
          {box(84, 66, 66, 16)}
        </>
      )}
      {kind === 'source' && (
        <>
          {box(10, 10, 140, 50, '#05070c')}
          <circle cx="80" cy="35" r="9" fill="#ffcf5a" />
          {box(10, 66, 66, 16)}
          <text x="16" y="78" fill="#e6e9ef" font-size="8">
            + Window Capture
          </text>
        </>
      )}
      {kind === 'vcam' && (
        <>
          {box(10, 10, 140, 50)}
          {box(84, 66, 66, 16, '#2b6cb0')}
          <text x="117" y="77" fill="#fff" font-size="7" text-anchor="middle">
            Start Virtual Camera
          </text>
        </>
      )}
      {kind === 'zoom' && (
        <>
          {box(10, 10, 140, 70)}
          <text x="20" y="30" fill="#e6e9ef" font-size="8">
            Camera
          </text>
          {box(20, 36, 120, 16, '#0f1420')}
          <text x="26" y="47" fill="#7cf0c5" font-size="8">
            OBS Virtual Camera ▾
          </text>
        </>
      )}
    </svg>
  );
}

/** "Use LiveLab in Zoom / Meet / Teams" (spec 08 §1). HTML only, never recorded. */
export function ObsGuide({ app }: { app: App }) {
  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (!obsGuideOpen.value) return false;
      obsGuideOpen.value = false;
      return true;
    });
  }, [app]);
  if (!obsGuideOpen.value) return null;
  const close = () => (obsGuideOpen.value = false);
  return (
    <div class="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="dialog obs-guide" role="dialog" aria-modal="true" aria-label="Use LiveLab in video calls">
        <header class="dialog-head">
          <h2>Use LiveLab in Zoom, Meet or Teams</h2>
          <button type="button" onClick={close} aria-label="Close guide">
            ✕
          </button>
        </header>
        <ol class="obs-steps">
          <li>
            <Pic kind="obs" />
            <div>
              <strong>Install OBS Studio</strong> (free, obsproject.com) and open it.
            </div>
          </li>
          <li>
            <Pic kind="source" />
            <div>
              <strong>Open the LiveLab output window</strong>, then in OBS add a <em>Window Capture</em>{' '}
              source and pick “LiveLab Output”. It shows only what students see: no toolbars or notes.
              <p>
                <button type="button" class="primary" onClick={() => app.commands.run('outputWindow')}>
                  {outputWindowOpen.value ? '✓ Output window open (focus it)' : '🖥 Open output window'}
                </button>
              </p>
            </div>
          </li>
          <li>
            <Pic kind="vcam" />
            <div>
              In OBS click <strong>Start Virtual Camera</strong>.
            </div>
          </li>
          <li>
            <Pic kind="zoom" />
            <div>
              In Zoom / Meet / Teams, choose <strong>OBS Virtual Camera</strong> as your camera. Keep the
              output window open (it can sit behind other windows).
            </div>
          </li>
        </ol>
        <p class="help-note">
          Nothing is uploaded: the output window is just another window on this computer.
        </p>
      </div>
    </div>
  );
}
