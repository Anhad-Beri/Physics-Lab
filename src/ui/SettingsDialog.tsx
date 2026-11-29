import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import {
  exportSettings,
  importSettings,
  resetGroup,
  settings,
  updateSettings,
  type SettingsGroup,
} from '../core/settings';
import type { App } from '../app/App';

export const settingsOpen = signal(false);
const activeTab = signal<SettingsGroup>('hands');

type Field =
  | {
      key: string;
      label: string;
      kind: 'range';
      min: number;
      max: number;
      step: number;
      fmt?: (v: number) => string;
    }
  | { key: string; label: string; kind: 'toggle' }
  | { key: string; label: string; kind: 'select'; options: { value: string | number; label: string }[] }
  | { key: string; label: string; kind: 'text' | 'password'; placeholder?: string };

const opts = (...v: (string | number)[]) => v.map((x) => ({ value: x, label: String(x) }));

const TABS: { id: SettingsGroup; label: string; fields: Field[] }[] = [
  {
    id: 'hands',
    label: '✋ Hands',
    fields: [
      {
        key: 'pinchOn',
        label: 'Pinch sensitivity',
        kind: 'range',
        min: 0.18,
        max: 0.4,
        step: 0.01,
        fmt: (v) => v.toFixed(2),
      },
      {
        key: 'holdMultiplier',
        label: 'Gesture hold time',
        kind: 'range',
        min: 0.5,
        max: 2,
        step: 0.1,
        fmt: (v) => `${v.toFixed(1)}×`,
      },
      { key: 'gestures.lock', label: 'Gesture lock (open palm)', kind: 'toggle' },
      { key: 'gestures.fist', label: 'Fist → pause', kind: 'toggle' },
      { key: 'gestures.thumbsUp', label: 'Thumbs-up → release', kind: 'toggle' },
      { key: 'gestures.peace', label: 'Peace → next', kind: 'toggle' },
      { key: 'gestures.callMe', label: 'Call-me → replay', kind: 'toggle' },
      { key: 'gestures.point', label: 'Point → inspect', kind: 'toggle' },
      { key: 'gestures.palmSwipe', label: 'Palm swipe → erase', kind: 'toggle' },
      { key: 'gestures.flick', label: 'Flick objects', kind: 'toggle' },
      { key: 'gestures.twoHand', label: 'Two-hand stretch/rotate', kind: 'toggle' },
      { key: 'laser', label: 'Laser pointer when pointing', kind: 'toggle' },
      { key: 'maxHands', label: 'Max hands', kind: 'select', options: opts(1, 2) },
      { key: 'smoothing', label: 'Smoothing', kind: 'select', options: opts('low', 'med', 'high') },
      { key: 'oneEuro', label: 'Speed-adaptive smoothing (One-Euro filter)', kind: 'toggle' },
      {
        key: 'palmSign',
        label: 'Palm-facing calibration',
        kind: 'select',
        options: [
          { value: 1, label: 'Normal' },
          { value: -1, label: 'Inverted' },
        ],
      },
      { key: 'leftHanded', label: 'Left-handed mode', kind: 'toggle' },
    ],
  },
  {
    id: 'display',
    label: '🎨 Display',
    fields: [
      {
        key: 'theme',
        label: 'Theme',
        kind: 'select',
        options: opts('dark', 'chalkboard', 'whiteboard', 'contrast'),
      },
      { key: 'bigText', label: 'Big text', kind: 'toggle' },
      { key: 'colorBlind', label: 'Colour-blind-safe palette', kind: 'toggle' },
      {
        key: 'cursorStyle',
        label: 'Cursor style',
        kind: 'select',
        options: opts('ring', 'dot', 'glow', 'hidden'),
      },
      { key: 'cursorInRecording', label: 'Show cursors in the recording', kind: 'toggle' },
      { key: 'mirror', label: 'Mirror camera', kind: 'toggle' },
      { key: 'autoFrame', label: 'Auto-framing (keep me centred)', kind: 'toggle' },
      {
        key: 'lighting.mode',
        label: 'Lighting boost',
        kind: 'select',
        options: [
          { value: 'off', label: 'Off' },
          { value: 'manual', label: 'Manual' },
          { value: 'auto', label: 'Auto (dark rooms)' },
        ],
      },
      {
        key: 'lighting.brightness',
        label: 'Brightness',
        kind: 'range',
        min: 0.5,
        max: 2,
        step: 0.05,
        fmt: (v) => `${v.toFixed(2)}×`,
      },
      {
        key: 'lighting.contrast',
        label: 'Contrast',
        kind: 'range',
        min: 0.5,
        max: 2,
        step: 0.05,
        fmt: (v) => `${v.toFixed(2)}×`,
      },
      {
        key: 'lighting.saturation',
        label: 'Saturation',
        kind: 'range',
        min: 0,
        max: 2,
        step: 0.05,
        fmt: (v) => `${v.toFixed(2)}×`,
      },
      { key: 'formulas', label: 'Show formulas in readouts', kind: 'toggle' },
      {
        key: 'trailSeconds',
        label: 'Motion trail length',
        kind: 'range',
        min: 1,
        max: 10,
        step: 1,
        fmt: (v) => `${v} s`,
      },
      {
        key: 'strobeInterval',
        label: 'Strobe interval',
        kind: 'range',
        min: 0.05,
        max: 0.5,
        step: 0.05,
        fmt: (v) => `${v.toFixed(2)} s`,
      },
      {
        key: 'graphWindow',
        label: 'Graph window',
        kind: 'range',
        min: 5,
        max: 30,
        step: 5,
        fmt: (v) => `${v} s`,
      },
      { key: 'sigFigs', label: 'Significant figures', kind: 'select', options: opts(2, 3, 4, 5) },
      { key: 'units', label: 'Speed units', kind: 'select', options: opts('m/s', 'km/h') },
      {
        key: 'unitStyle',
        label: 'Unit style',
        kind: 'select',
        options: [
          { value: 'slash', label: '3.2 m/s' },
          { value: 'index', label: '3.2 m·s⁻¹' },
        ],
      },
      { key: 'simulatedFootnotes', label: '"Simulated" footnotes', kind: 'toggle' },
    ],
  },
  {
    id: 'physics',
    label: '🌍 Physics',
    fields: [
      {
        key: 'gravity',
        label: 'Default gravity',
        kind: 'select',
        options: opts('Earth', 'Moon', 'Mars', 'Jupiter', 'Zero-g'),
      },
      { key: 'air', label: 'Air resistance on by default', kind: 'toggle' },
      { key: 'autoResumeAfterReplay', label: 'Auto-resume after replay', kind: 'toggle' },
      { key: 'autoSnap', label: 'Solid pen snaps shapes (circle → ball, box, ramp…)', kind: 'toggle' },
      { key: 'scaleMassWithSize', label: 'Two-hand resize scales mass', kind: 'toggle' },
      {
        key: 'replaySeconds',
        label: 'Replay length',
        kind: 'range',
        min: 2,
        max: 10,
        step: 1,
        fmt: (v) => `${v} s`,
      },
    ],
  },
  {
    id: 'recording',
    label: '⏺ Recording',
    fields: [
      {
        key: 'preset',
        label: 'Default quality',
        kind: 'select',
        options: opts('480p', '720p', '1080p', 'vertical'),
      },
      { key: 'captions', label: 'Live captions', kind: 'toggle' },
      { key: 'burnInCaptions', label: 'Burn captions into the video', kind: 'toggle' },
      {
        key: 'countdown',
        label: 'Countdown',
        kind: 'select',
        options: [0, 3, 5].map((v) => ({ value: v, label: `${v} s` })),
      },
    ],
  },
  {
    id: 'voice',
    label: '🎙 Voice',
    fields: [
      { key: 'enabled', label: 'Voice commands', kind: 'toggle' },
      { key: 'wakeWord', label: 'Wake word ("LiveLab …")', kind: 'toggle' },
      {
        key: 'language',
        label: 'Language',
        kind: 'select',
        options: opts('en-US', 'en-GB', 'en-IN', 'en-AU'),
      },
    ],
  },
  {
    id: 'live',
    label: '📡 Live',
    fields: [
      {
        key: 'brokerUrl',
        label: 'PeerJS broker URL (blank = public)',
        kind: 'text',
        placeholder: 'https://…',
      },
    ],
  },
  {
    id: 'integrations',
    label: '🔌 Integrations',
    fields: [
      {
        key: 'anthropicKey',
        label: 'Anthropic API key (AI quiz, stored on this device)',
        kind: 'password',
        placeholder: 'sk-ant-…',
      },
      { key: 'model', label: 'Model id', kind: 'text' },
    ],
  },
  {
    id: 'performance',
    label: '⚡ Performance',
    fields: [{ key: 'mode', label: 'Performance mode', kind: 'select', options: opts('auto', 'on', 'off') }],
  },
];

function getPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);
}

function setField(group: SettingsGroup, path: string, value: unknown): void {
  const [head, sub] = path.split('.');
  const cur = settings.value[group] as Record<string, unknown>;
  const patch = sub
    ? { [head]: { ...(cur[head] as Record<string, unknown>), [sub]: value } }
    : { [head]: value };
  updateSettings(group, patch as never);
}

function FieldRow({ group, f }: { group: SettingsGroup; f: Field }) {
  const v = getPath(settings.value[group] as Record<string, unknown>, f.key);
  const id = `set-${group}-${f.key}`;
  let control;
  switch (f.kind) {
    case 'range':
      control = (
        <span class="range">
          <input
            id={id}
            type="range"
            min={f.min}
            max={f.max}
            step={f.step}
            value={Number(v)}
            onInput={(e) => setField(group, f.key, Number((e.target as HTMLInputElement).value))}
          />
          <output for={id}>{f.fmt ? f.fmt(Number(v)) : String(v)}</output>
        </span>
      );
      break;
    case 'toggle':
      control = (
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={!!v}
          onChange={(e) => setField(group, f.key, (e.target as HTMLInputElement).checked)}
        />
      );
      break;
    case 'select':
      control = (
        <select
          id={id}
          value={String(v)}
          onChange={(e) => {
            const raw = (e.target as HTMLSelectElement).value;
            const o = f.options.find((x) => String(x.value) === raw);
            setField(group, f.key, o ? o.value : raw);
          }}
        >
          {f.options.map((o) => (
            <option value={String(o.value)}>{o.label}</option>
          ))}
        </select>
      );
      break;
    default:
      control = (
        <input
          id={id}
          type={f.kind as 'text' /* text | password; preact types reject the union */}
          value={String(v ?? '')}
          placeholder={f.placeholder}
          autoComplete="off"
          spellcheck={false}
          onChange={(e) => setField(group, f.key, (e.target as HTMLInputElement).value.trim())}
        />
      );
  }
  return (
    <div class="set-row">
      <label for={id}>{f.label}</label>
      {control}
    </div>
  );
}

function download(name: string, text: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Settings dialog (spec 09 §1): tabs, reset per tab, export/import JSON. Never recorded (HTML). */
export function SettingsDialog({ app }: { app: App }) {
  const ref = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    app.commands.register({
      name: 'settings',
      label: 'Settings',
      keys: [','],
      run: () => (settingsOpen.value = !settingsOpen.value),
    });
    app.escapeHandlers.unshift(() => {
      if (!settingsOpen.value) return false;
      settingsOpen.value = false;
      return true;
    });
  }, [app]);
  useEffect(() => {
    if (settingsOpen.value)
      ref.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [settingsOpen.value]);
  if (!settingsOpen.value) return null;
  const tab = TABS.find((t) => t.id === activeTab.value) ?? TABS[0];
  void settings.value; // re-render on change
  const close = () => (settingsOpen.value = false);
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={ref}
        class="dialog panel settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
      >
        <header>
          <h2 id="settings-title">Settings</h2>
          <button type="button" class="icon" aria-label="Close settings" onClick={close}>
            ✕
          </button>
        </header>
        <div class="settings-body">
          <div class="tabs" role="tablist" aria-orientation="vertical" aria-label="Settings groups">
            {TABS.map((t, i) => (
              <button
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={t.id === tab.id}
                aria-controls={`panel-${t.id}`}
                tabIndex={t.id === tab.id ? 0 : -1}
                onClick={() => (activeTab.value = t.id)}
                onKeyDown={(e) => {
                  const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
                  if (!d) return;
                  e.preventDefault();
                  const next = TABS[(i + d + TABS.length) % TABS.length];
                  activeTab.value = next.id;
                  setTimeout(() => document.getElementById(`tab-${next.id}`)?.focus());
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <section class="tab-panel" role="tabpanel" id={`panel-${tab.id}`} aria-labelledby={`tab-${tab.id}`}>
            {tab.fields.map((f) => (
              <FieldRow key={`${tab.id}.${f.key}`} group={tab.id} f={f} />
            ))}
            <div class="row end">
              <button type="button" class="btn" onClick={() => resetGroup(tab.id)}>
                Reset this tab
              </button>
            </div>
          </section>
        </div>
        <footer class="row">
          <button
            type="button"
            class="btn"
            onClick={() => download('livelab-settings.json', exportSettings())}
          >
            ⬇ Export settings
          </button>
          <button type="button" class="btn" onClick={() => file.current?.click()}>
            ⬆ Import settings
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (!f) return;
              try {
                importSettings(await f.text());
                app.toast('⚙ Settings imported', 'success');
              } catch {
                app.toast('That file is not a LiveLab settings file', 'error');
              }
            }}
          />
          <span class="muted small">Saved automatically on this device.</span>
        </footer>
      </div>
    </div>
  );
}
