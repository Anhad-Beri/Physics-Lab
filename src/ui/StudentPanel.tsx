import { useRef, useState } from 'preact/hooks';
import type { App } from '../app/App';
import { lesson, sceneIndex } from '../app/lessonSetup';
import { startCameraMode, stopCameraMode } from '../app/cameraMode';
import { store } from '../core/store';
import { liveFollowUi } from '../app/liveFollow';
import { codeToHost } from '../live/liveState';
import { cardView } from '../app/cardSetup';
import { LETTERS } from '../teaching/predictCard';

/** Student play mode side panel (spec 08 §3): lesson, scene list, open a file, optional camera. */
export function StudentPanel({ app }: { app: App }) {
  const l = lesson.value;
  const idx = sceneIndex.value;
  const file = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState<'off' | 'starting' | 'on'>('off');
  const [code, setCode] = useState('');
  const live = liveFollowUi.value;
  if (live.status !== 'off') return <LivePanel app={app} />;
  const join = (e: Event) => {
    e.preventDefault();
    if (code.trim()) location.hash = `live=${encodeURIComponent(codeToHost(code))}`;
  };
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
      <form class="row" onSubmit={join}>
        <input
          type="text"
          value={code}
          maxLength={8}
          placeholder="Code"
          aria-label="Live class code"
          onInput={(e) => setCode(e.currentTarget.value)}
        />
        <button type="submit">Join live</button>
      </form>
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

const LIVE_STATUS: Record<string, string> = {
  connecting: 'Joining…',
  reconnecting: '⟳ Reconnecting…',
  ended: 'The live class has ended',
};

/** Following a live class: what the teacher is showing, read-only; votes on question cards. */
function LivePanel({ app }: { app: App }) {
  const live = liveFollowUi.value;
  const cv = cardView.value;
  const card = cv.card;
  return (
    <aside class="student-panel" aria-label="Lesson">
      <h1 class="student-title" data-testid="student-title">
        {live.title || 'Live class'}
      </h1>
      <p class="student-live" data-testid="live-status">
        {live.status === 'live'
          ? `🔴 Live · scene ${live.idx + 1} of ${Math.max(1, live.n)}`
          : LIVE_STATUS[live.status]}
      </p>
      {card && cv.phase === 'asking' && (
        <div class="student-vote" role="group" aria-label="Your answer">
          <p>{card.question}</p>
          {card.options.map((o, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={cv.chosen === i}
              onClick={() => app.commands.run('cardChoose', { option: i })}
            >
              {LETTERS[i]}. {o}
            </button>
          ))}
        </div>
      )}
      {card && cv.phase === 'answered' && cv.chosen !== null && card.answer !== undefined && (
        <p data-testid="vote-result">
          {cv.chosen === card.answer ? '✔ You got it!' : `✗ The answer was ${LETTERS[card.answer]}`}
        </p>
      )}
      <p class="muted small">
        You are watching your teacher's stage live. When a question card appears, tap your answer.
      </p>
    </aside>
  );
}
