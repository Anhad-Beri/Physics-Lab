import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { FaceDetector } from '@mediapipe/tasks-vision';
import type { App } from '../app/App';
import { ensureCamera } from '../app/cameraMode';
import { levelFromRms, rms, SPEAK_LEVEL } from '../audio/analysis';
import { settings, updateSettings, type Settings } from '../core/settings';
import { store } from '../core/store';
import {
  LEVEL_ICON,
  framingCheck,
  handCheck,
  lightCheck,
  meanLuma,
  micCheck,
  storageCheck,
  type CheckResult,
  type FaceBox,
} from '../recording/preflightChecks';
import { getFaceDetector } from '../vision/face';

export const preflightOpen = signal(false);

export interface PreflightChoice {
  preset: Settings['recording']['preset'];
  layout: Settings['recording']['layout'];
  captions: boolean;
  countdown: 0 | 3 | 5;
}

type Checks = Record<'framing' | 'light' | 'hands' | 'mic' | 'storage', CheckResult>;
const PENDING: CheckResult = { level: 'pending', text: 'Checking…' };
const LABELS: Record<keyof Checks, string> = {
  framing: 'Framing',
  light: 'Light',
  hands: 'Hand tracking',
  mic: 'Microphone',
  storage: 'Storage',
};

/** Open the preflight, or go straight to recording when the user turned it off. */
export function beginRecordingFlow(app: App): void {
  if (settings.value.recording.skipPreflight) {
    startWith(app, currentChoice());
    return;
  }
  preflightOpen.value = true;
}

function currentChoice(): PreflightChoice {
  const r = settings.value.recording;
  return { preset: r.preset, layout: r.layout, captions: r.captions, countdown: r.countdown };
}

function startWith(app: App, c: PreflightChoice): void {
  app.lastPreflight = c;
  if (app.commands.has('recordStart')) app.commands.run('recordStart', { ...c });
  else app.toast('Recording arrives in a later build: your choices are saved', 'info');
}

/** Preflight check (spec 09 §3): live traffic lights + output choices. HTML only, never recorded. */
export function Preflight({ app }: { app: App }) {
  useEffect(() => {
    app.commands.register({
      name: 'preflight',
      label: 'Check camera, light and mic',
      run: () => (preflightOpen.value = true),
    });
    // Until the recorder lands (later task), Record opens the preflight.
    if (!app.commands.has('record'))
      app.commands.register({
        name: 'record',
        label: 'Record',
        keys: ['F9', 'Ctrl+R'],
        run: () => beginRecordingFlow(app),
      });
    app.escapeHandlers.unshift(() => {
      if (!preflightOpen.value) return false;
      preflightOpen.value = false;
      return true;
    });
  }, [app]);
  if (!preflightOpen.value) return null;
  return <PreflightPanel app={app} />;
}

function PreflightPanel({ app }: { app: App }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [checks, setChecks] = useState<Checks>({
    framing: PENDING,
    light: PENDING,
    hands: PENDING,
    mic: PENDING,
    storage: PENDING,
  });
  const [meter, setMeter] = useState(0);
  const [choice, setChoice] = useState<PreflightChoice>(currentChoice);
  const [skip, setSkip] = useState(settings.value.recording.skipPreflight);

  useEffect(() => {
    const prevState = store.recorder.value;
    store.recorder.value = 'preflight';
    let alive = true;
    let face: FaceDetector | null = null;
    let faceState: 'ready' | 'loading' | 'unavailable' = 'loading';
    let faceBox: FaceBox | null = null;
    let lastSpoke = performance.now();
    let micOk = false;
    let storage: CheckResult = PENDING;
    const small = document.createElement('canvas');
    small.width = 64;
    small.height = 36;
    const sctx = small.getContext('2d', { willReadFrequently: true });

    void ensureCamera(app).then((ok) => {
      if (!ok && alive) faceState = 'unavailable';
    });
    void app.mic?.acquire('preflight').then((ok) => (micOk = ok));
    getFaceDetector()
      .then((f) => {
        face = f;
        faceState = 'ready';
      })
      .catch(() => (faceState = 'unavailable'));
    const est = navigator.storage?.estimate?.();
    if (est) est.then((e) => (storage = storageCheck(e))).catch(() => (storage = storageCheck(null)));
    else storage = storageCheck(null);

    const draw = () => {
      const c = canvas.current;
      const cam = app.camera;
      const g = c?.getContext('2d');
      if (!c || !g) return;
      g.fillStyle = '#111';
      g.fillRect(0, 0, c.width, c.height);
      if (cam?.ready) {
        g.save();
        if (app.mirror) {
          g.translate(c.width, 0);
          g.scale(-1, 1);
        }
        g.drawImage(cam.video, 0, 0, c.width, c.height);
        g.restore();
      }
      // Framing guide: head oval and hand zones.
      g.strokeStyle = 'rgba(124,240,197,0.8)';
      g.setLineDash([6, 5]);
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(c.width / 2, c.height * 0.36, c.width * 0.11, c.height * 0.22, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeRect(c.width * 0.05, c.height * 0.1, c.width * 0.9, c.height * 0.85);
      g.setLineDash([]);
    };

    const tick = () => {
      if (!alive) return;
      const now = performance.now();
      const cam = app.camera;
      let luma: number | null = null;
      if (cam?.ready && sctx) {
        sctx.drawImage(cam.video, 0, 0, small.width, small.height);
        luma = meanLuma(sctx.getImageData(0, 0, small.width, small.height).data);
        if (face && faceState === 'ready') {
          try {
            const d = face.detectForVideo(cam.video, now).detections?.[0]?.boundingBox;
            const vw = cam.video.videoWidth || 1;
            const vh = cam.video.videoHeight || 1;
            faceBox = d ? { x: d.originX / vw, y: d.originY / vh, w: d.width / vw, h: d.height / vh } : null;
          } catch {
            /* keep the last box */
          }
        }
      }
      let level = 0;
      if (app.mic?.sample()) {
        level = levelFromRms(rms(app.mic.td));
        if (level > SPEAK_LEVEL) lastSpoke = now;
      }
      setMeter(level);
      const scores = (app.hands?.scoreLog ?? []).filter((s) => now - s.t < 2000).map((s) => s.score);
      setChecks({
        framing: cam?.ready || faceState === 'unavailable' ? framingCheck(faceBox, faceState) : PENDING,
        light: lightCheck(luma),
        hands: handCheck(scores, !!app.hands),
        mic: micCheck({ available: micOk || !!app.mic?.on, level, silentMs: now - lastSpoke }),
        storage,
      });
      draw();
    };
    const id = window.setInterval(tick, 200);
    tick();
    return () => {
      alive = false;
      window.clearInterval(id);
      app.mic?.release('preflight');
      if (store.recorder.value === 'preflight')
        store.recorder.value = prevState === 'preflight' ? 'idle' : prevState;
    };
  }, [app]);

  const close = () => (preflightOpen.value = false);
  const start = () => {
    updateSettings('recording', { ...choice, skipPreflight: skip });
    preflightOpen.value = false;
    startWith(app, choice);
  };
  const set = <K extends keyof PreflightChoice>(k: K, v: PreflightChoice[K]) =>
    setChoice((c) => ({
      ...c,
      [k]: v,
      ...(k === 'preset' && v === 'vertical' ? { layout: 'vertical' } : {}),
    }));
  const boost = () =>
    app.commands.has('lightBoost')
      ? app.commands.run('lightBoost', { auto: true })
      : app.toast('Lighting boost arrives with camera effects', 'info');

  return (
    <div class="dialog-backdrop">
      <div class="dialog preflight" role="dialog" aria-modal="true" aria-label="Preflight check">
        <header class="dialog-head">
          <h2>Ready to record?</h2>
          <button type="button" onClick={close} aria-label="Close preflight">
            ✕
          </button>
        </header>
        <div class="preflight-body">
          <div class="preflight-preview">
            <canvas ref={canvas} width={480} height={270} aria-label="Camera preview with framing guide" />
            <div
              class="meter"
              role="meter"
              aria-label="Microphone level"
              aria-valuemin={0}
              aria-valuemax={1}
              aria-valuenow={Number(meter.toFixed(2))}
            >
              <div class="meter-fill" style={{ width: `${Math.round(meter * 100)}%` }} />
            </div>
            <p class="help-note">Say something to test the mic. Raise both hands to test tracking.</p>
          </div>
          <ul class="preflight-checks" aria-label="Checks" aria-live="polite">
            {(Object.keys(LABELS) as (keyof Checks)[]).map((k) => (
              <li key={k} data-check={k} data-level={checks[k].level}>
                <span aria-hidden="true">{LEVEL_ICON[checks[k].level]}</span> <strong>{LABELS[k]}:</strong>{' '}
                {checks[k].text}
                {checks[k].action === 'boost' && (
                  <button type="button" class="link" onClick={boost}>
                    Boost lighting
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
        <fieldset class="preflight-out">
          <legend>Output</legend>
          <label>
            Size
            <select
              value={choice.preset}
              onChange={(e) => set('preset', e.currentTarget.value as PreflightChoice['preset'])}
            >
              <option value="480p">480p</option>
              <option value="720p">720p (recommended)</option>
              <option value="1080p">1080p</option>
              <option value="vertical">Vertical 9:16 (phones)</option>
            </select>
          </label>
          <label>
            Layout
            <select
              value={choice.layout}
              onChange={(e) => set('layout', e.currentTarget.value as PreflightChoice['layout'])}
            >
              <option value="full">Full: physics in the room</option>
              <option value="board">Board + teacher bubble</option>
              <option value="side">Side by side</option>
              <option value="teacher">Teacher only</option>
              <option value="vertical">Vertical</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={choice.captions}
              onChange={(e) => set('captions', e.currentTarget.checked)}
            />{' '}
            Captions
          </label>
          <label>
            Countdown
            <select
              value={String(choice.countdown)}
              onChange={(e) => set('countdown', Number(e.currentTarget.value) as 0 | 3 | 5)}
            >
              <option value="0">None</option>
              <option value="3">3 s</option>
              <option value="5">5 s</option>
            </select>
          </label>
        </fieldset>
        <footer class="dialog-foot">
          <label>
            <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.currentTarget.checked)} /> Don't
            show this again
          </label>
          <span class="spacer" />
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="button" class="primary" onClick={start}>
            ● Start recording
          </button>
        </footer>
      </div>
    </div>
  );
}
