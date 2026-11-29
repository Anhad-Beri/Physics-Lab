import { helpOpen } from '../app/presentKeys';
import { useEffect, useRef } from 'preact/hooks';
import type { App } from '../app/App';
import { commandsVersion } from '../app/commands';
import { KEYMAP, type KeyBinding } from '../input/sources/KeyboardSource';
import { APP_VERSION } from '../app/robustness';

export { helpOpen };

/** Gesture cheat sheet (spec 02 §4, spec 09 §8): icon, gesture, what it does, key equivalent. */
export const GESTURE_HELP: { icon: string; name: string; does: string; key: string }[] = [
  { icon: '🤏', name: 'Pinch', does: 'Grab, drag and throw things; tap to select', key: 'Mouse drag' },
  { icon: '🤏⏳', name: 'Pinch and hold on empty space', does: 'Equipment menu', key: 'E' },
  { icon: '✊', name: 'Fist (hold)', does: 'Pause / resume time', key: 'P' },
  { icon: '👍', name: 'Thumbs up (hold)', does: 'Release / fire / reveal', key: 'Space' },
  { icon: '✌️', name: 'Peace (hold)', does: 'Next step; swipe left for previous', key: '→ / ←' },
  { icon: '🤙', name: 'Call me (hold)', does: 'Instant replay', key: 'Q' },
  { icon: '☝️', name: 'Point (hold over a thing)', does: 'Inspect its numbers', key: 'Click' },
  { icon: '🖐️💨', name: 'Palm swipe', does: 'Erase chalk', key: 'X' },
  { icon: '✋', name: 'Palm to camera, still 1 s', does: 'Gesture lock on / off', key: 'L' },
  {
    icon: '🤏🤏',
    name: 'Two-hand pinch',
    does: 'Stretch / rotate a thing; zoom on empty space',
    key: '+ / -',
  },
];

const GROUPS = ['Experiment', 'Time', 'Edit', 'Lesson', 'Tools', 'Teaching', 'Recording', 'View'];

/** Visible cheat-sheet rows grouped; same command bindings merged into one row. */
export function keyRows(
  map: KeyBinding[] = KEYMAP,
): { group: string; keys: string[]; desc: string; command: string }[] {
  const rows: { group: string; keys: string[]; desc: string; command: string }[] = [];
  for (const b of map) {
    if (b.hidden || !b.desc) continue;
    const prev = rows.find((r) => r.desc === b.desc && r.command === b.command);
    if (prev) prev.keys.push(b.label ?? b.key);
    else rows.push({ group: b.group ?? 'View', keys: [b.label ?? b.key], desc: b.desc, command: b.command });
  }
  return rows;
}

/** Help / cheat sheet dialog (`?`, `H`). HTML: never recorded. */
export function HelpDialog({ app }: { app: App }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    app.escapeHandlers.unshift(() => {
      if (!helpOpen.value) return false;
      helpOpen.value = false;
      return true;
    });
  }, [app]);
  useEffect(() => {
    if (helpOpen.value) ref.current?.querySelector<HTMLElement>('button')?.focus();
  }, [helpOpen.value]);
  if (!helpOpen.value) return null;
  void commandsVersion.value;
  const rows = keyRows();
  const close = () => (helpOpen.value = false);
  return (
    <div class="dialog-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="dialog help-dialog" role="dialog" aria-modal="true" aria-label="Help" ref={ref}>
        <header class="dialog-head">
          <h2>Gestures and keys</h2>
          <button type="button" onClick={close} aria-label="Close help">
            ✕
          </button>
        </header>
        <div class="help-cols">
          <section aria-label="Gestures">
            <h3>Hands</h3>
            <table class="help-table">
              <tbody>
                {GESTURE_HELP.map((g) => (
                  <tr key={g.name}>
                    <td class="help-icon" aria-hidden="true">
                      {g.icon}
                    </td>
                    <th scope="row">{g.name}</th>
                    <td>{g.does}</td>
                    <td>
                      <kbd>{g.key}</kbd>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p class="help-actions">
              <button type="button" onClick={() => app.commands.run('copyDiagnostics')}>
                📋 Copy diagnostics
              </button>{' '}
              <button
                type="button"
                onClick={() => {
                  helpOpen.value = false;
                  app.commands.run('onboarding');
                }}
              >
                🎓 Quick start tutorial
              </button>{' '}
              <button
                type="button"
                onClick={() => {
                  helpOpen.value = false;
                  app.commands.run('obsGuide');
                }}
              >
                🎥 Zoom / Meet / Teams
              </button>{' '}
              <button type="button" onClick={() => app.commands.run('resetOnboarding')}>
                Reset onboarding
              </button>{' '}
              <span class="help-note">LiveLab {APP_VERSION}. Everything stays on this computer.</span>
            </p>
            <p class="help-note">Presentation clickers: → / PageDown next, ← / PageUp previous, B blank.</p>
          </section>
          <section aria-label="Keyboard map">
            <h3>Keyboard</h3>
            {GROUPS.map((grp) => {
              const rs = rows.filter((r) => r.group === grp);
              if (!rs.length) return null;
              return (
                <table class="help-table" key={grp}>
                  <caption>{grp}</caption>
                  <tbody>
                    {rs.map((r) => (
                      <tr key={r.desc} class={app.commands.has(r.command) ? '' : 'help-soon'}>
                        <td>
                          {r.keys.map((k) => (
                            <kbd key={k}>{k}</kbd>
                          ))}
                        </td>
                        <td>
                          {r.desc}
                          {!app.commands.has(r.command) && <span class="help-badge"> (coming soon)</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            })}
          </section>
        </div>
      </div>
    </div>
  );
}
