import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { App } from '../app/App';
import { takeCaptions } from '../app/captionsSetup';
import { takeLog } from '../app/eventLogSetup';
import { trimApi, trimOpen } from '../app/trimSetup';
import { firstActivityMs, fmtTrimTime, keyTimesMs, snapIn } from '../recording/trim';

const THUMB_EVERY_S = 2;

/** Filmstrip: a thumbnail every 2 s, grabbed by seeking a hidden copy of the video. */
function useFilmstrip(url: string | null, durationMs: number): string[] {
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    if (!url || !durationMs) return;
    let dead = false;
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    v.src = url;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 54;
    const g = c.getContext('2d');
    const times: number[] = [];
    for (let t = 0; t < durationMs / 1000; t += THUMB_EVERY_S) times.push(t);
    const seek = (t: number) =>
      new Promise<void>((res) => {
        const done = () => {
          v.removeEventListener('seeked', done);
          res();
        };
        v.addEventListener('seeked', done);
        v.currentTime = Math.max(0, Math.min(t + 0.05, durationMs / 1000 - 0.05));
        setTimeout(done, 1500);
      });
    const grab = async () => {
      const out: string[] = [];
      for (const t of times) {
        if (dead) return;
        await seek(t);
        g?.drawImage(v, 0, 0, c.width, c.height);
        out.push(c.toDataURL('image/jpeg', 0.6));
        if (!dead) setThumbs([...out]);
      }
    };
    v.addEventListener('loadeddata', () => void grab(), { once: true });
    return () => {
      dead = true;
      v.removeAttribute('src');
      v.load();
    };
  }, [url, durationMs]);
  return thumbs;
}

/** Trim editor (spec 06 §6). HTML only, never recorded. */
export function TrimDialog({ app }: { app: App }) {
  const open = trimOpen.value;
  const res = open ? app.recorder?.result : null;
  const dur = res?.durationMs ?? 0;
  const [inMs, setIn] = useState(0);
  const [outMs, setOut] = useState(dur);
  const [keys, setKeys] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const url = useMemo(() => (res?.blob ? URL.createObjectURL(res.blob) : null), [res?.blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const thumbs = useFilmstrip(url, dur);

  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (!trimOpen.value) return false;
      trimOpen.value = false;
      return true;
    });
  }, [app]);
  useEffect(() => {
    if (!open) return;
    setIn(0);
    setOut(dur);
    void trimApi()
      ?.source()
      .then((s) => setKeys(s ? keyTimesMs(s.chunks) : []));
  }, [open, dur]);
  if (!open || !res) return null;

  const snapped = snapIn(keys, inMs);
  const close = () => (trimOpen.value = false);
  const playSel = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = snapped / 1000;
    void v.play();
    const stop = () => {
      if (v.currentTime * 1000 >= outMs) {
        v.pause();
        v.removeEventListener('timeupdate', stop);
      }
    };
    v.addEventListener('timeupdate', stop);
  };
  const cutBeginning = () => {
    const t = firstActivityMs(
      takeLog.value?.events ?? [],
      (takeCaptions.value ?? []).map((c) => c.start),
    );
    if (t === null) {
      app.toast('Nothing happened in this take yet to cut up to', 'info');
      return;
    }
    setIn(Math.min(t, outMs - 1000));
  };
  const apply = async () => {
    setBusy(true);
    const sel = await trimApi()?.apply(inMs, outMs);
    setBusy(false);
    if (sel) close();
  };
  const pct = (ms: number) => `${dur ? (ms / dur) * 100 : 0}%`;
  return (
    <div class="dialog-backdrop">
      <div class="dialog trim" role="dialog" aria-modal="true" aria-label="Trim recording">
        <header class="dialog-head">
          <h2>✂ Trim</h2>
          <button type="button" onClick={close} aria-label="Close trim">
            ✕
          </button>
        </header>
        {url && (
          <video ref={video} class="review-player" src={url} controls playsInline aria-label="Trim preview" />
        )}
        <div class="trim-timeline" aria-hidden="true">
          <div class="filmstrip">
            {thumbs.map((t) => (
              <img src={t} alt="" width={96} height={54} />
            ))}
          </div>
          <div class="trim-cut" style={{ left: 0, width: pct(snapped) }} />
          <div class="trim-cut" style={{ left: pct(outMs), right: 0 }} />
        </div>
        <div class="trim-controls">
          <label>
            In <strong data-testid="trim-in">{fmtTrimTime(inMs)}</strong>
            <input
              type="range"
              aria-label="Trim start"
              min={0}
              max={dur}
              step={100}
              value={inMs}
              onInput={(e) => setIn(Math.min(Number(e.currentTarget.value), outMs - 500))}
            />
          </label>
          <label>
            Out <strong data-testid="trim-out">{fmtTrimTime(outMs)}</strong>
            <input
              type="range"
              aria-label="Trim end"
              min={0}
              max={dur}
              step={100}
              value={outMs}
              onInput={(e) => setOut(Math.max(Number(e.currentTarget.value), inMs + 500))}
            />
          </label>
          <p class="muted small" data-testid="trim-snap">
            {snapped !== inMs
              ? `Start snapped to ${fmtTrimTime(snapped)} (keyframe)`
              : 'Start is on a keyframe'}{' '}
            · new length {fmtTrimTime(outMs - snapped)}
          </p>
        </div>
        <footer class="dialog-foot">
          <button type="button" onClick={playSel}>
            ▶ Play selection
          </button>
          <button type="button" onClick={cutBeginning}>
            ⏩ Cut beginning
          </button>
          <span class="spacer" />
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="button" class="primary" disabled={busy} onClick={() => void apply()}>
            {busy ? 'Trimming…' : '✂ Apply trim'}
          </button>
        </footer>
      </div>
    </div>
  );
}
