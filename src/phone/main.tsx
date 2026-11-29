import { render } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { transportFor } from '../live/peer';
import { PhoneClient } from '../live/phoneClient';
import { parsePhoneHash } from '../live/protocol';
import './phone.css';

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

interface Btn {
  cmd: string;
  label: string;
  big?: boolean;
}

function Remote({ client }: { client: PhoneClient }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    client.onChange = () => setTick((n) => n + 1);
    client.start();
    return () => client.stop();
  }, [client]);
  const s = client.state;
  const recOn = s?.recording === 'recording' || s?.recording === 'paused';
  const press = (cmd: string) => {
    if (client.send(cmd)) navigator.vibrate?.(15);
  };
  const buttons: Btn[] = [
    { cmd: 'prev', label: '◀ Previous', big: true },
    { cmd: 'next', label: 'Next ▶', big: true },
    { cmd: 'release', label: '🚀 Release / Fire', big: true },
    { cmd: 'pause', label: s?.paused ? '▶ Resume' : '⏸ Pause', big: true },
    { cmd: 'slowmo', label: `🐢 Slow-mo${s && s.timeScale !== 1 ? ` (${s.timeScale}×)` : ''}` },
    { cmd: 'replay', label: '⟲ Replay' },
    { cmd: 'undo', label: '↶ Undo' },
    { cmd: 'reset', label: '⟳ Reset' },
    { cmd: 'record', label: recOn ? '■ Stop recording' : '● Record' },
    { cmd: 'lock', label: s?.locked ? '🔓 Unlock gestures' : '🔒 Lock gestures' },
  ];
  const statusText =
    client.status === 'connected'
      ? 'Connected'
      : client.status === 'rejected'
        ? 'This link has expired: scan the QR code again'
        : client.status === 'reconnecting'
          ? 'Reconnecting…'
          : 'Connecting…';
  const live = client.status === 'connected';
  return (
    <main class={`remote ${live ? 'live' : 'offline'}`}>
      <header>
        <div class="status" role="status" data-testid="status" data-status={client.status}>
          {live ? '🟢' : '🟠'} {statusText}
        </div>
        {recOn && (
          <div class="rec" data-testid="rec">
            ● {fmt(s?.elapsed ?? 0)}
          </div>
        )}
      </header>
      <h1 data-testid="scene">{s?.scene || 'LiveLab'}</h1>
      {s?.step && <h2 data-testid="step">{s.step}</h2>}
      <div class="buttons">
        {buttons.map((b) => (
          <button
            type="button"
            key={b.cmd}
            class={b.big ? 'big' : ''}
            disabled={!live}
            onClick={() => press(b.cmd)}
          >
            {b.label}
          </button>
        ))}
      </div>
      <section class="notes" aria-label="Speaker notes" data-testid="notes">
        {s?.notes ? s.notes : <em>No notes for this scene.</em>}
      </section>
    </main>
  );
}

function App() {
  const target = useMemo(() => parsePhoneHash(location.hash), []);
  const client = useMemo(
    () => (target ? new PhoneClient(transportFor(target.transport), target.peer, target.key) : null),
    [target],
  );
  if (!client)
    return (
      <main class="remote offline">
        <h1>LiveLab Remote</h1>
        <p>Open this page by scanning the QR code from “📱 Phone remote” in LiveLab.</p>
      </main>
    );
  return <Remote client={client} />;
}

render(<App />, document.getElementById('app')!);
