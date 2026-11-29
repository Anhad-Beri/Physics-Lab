import { useRef, useState } from 'preact/hooks';
import type { App } from '../app/App';
import { lesson, sceneIndex } from '../app/lessonSetup';
import { startCameraMode, stopCameraMode } from '../app/cameraMode';
import { store } from '../core/store';

/** Student play mode side panel (spec 08 §3): lesson, scene list, open a file, optional camera. */
export function StudentPanel({ app }: { app: App }) {
  const l = lesson.value;
  const idx = sceneIndex.value;
  const file = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState<'off' | 'starting' | 'on'>('off');
  const camOn = store.inputMode.value === 'camera';
  const open = async (f: File | undefined) => {
    if (!f) return;
    await app.lessons?.importFile(f);
  };
  const toggleCam = async () => {
    if (camOn) {
      stopCameraMode(app);
      setCam('off');
      return;
    }
    setCam('starting');
    const r = await startCameraMode(app);
    setCam(r === 'ok' ? 'on' : 'off');
    if (r !== 'ok') app.toast("Couldn't start the camera: keep using mouse or touch", 'warn');
  };
  return (
    <aside class="student-panel" aria-label="Lesson">
      <h1 class="student-title" data-testid="student-title">
        {l?.title ?? 'LiveLab'}
      </h1>
      {l && l.scenes.length > 1 && (
        <ol class="student-scenes" aria-label="Scenes">
          {l.scenes.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                class={i === idx ? 'on' : ''}
                aria-current={i === idx ? 'true' : undefined}
                onClick={() => app.commands.run('sceneGoto', { index: i })}
              >
                {i + 1}. {s.title || `Scene ${i + 1}`}
              </button>
            </li>
          ))}
        </ol>
      )}
      <button type="button" onClick={() => file.current?.click()}>
        📂 Open a lesson file
      </button>
      <input
        ref={file}
        type="file"
        accept=".livelab,application/x-livelab,application/json"
        hidden
        aria-label="Lesson file"
        onChange={(e) => void open(e.currentTarget.files?.[0])}
      />
      <button
        type="button"
        aria-pressed={camOn}
        disabled={cam === 'starting'}
        onClick={() => void toggleCam()}
      >
        {camOn ? '📷 Camera hands: on' : '📷 Use my camera for hands'}
      </button>
      <p class="muted small">
        Grab, throw and build with the mouse or a finger. Two fingers work like two hands. Nothing you do here
        is recorded or sent anywhere.
      </p>
    </aside>
  );
}
