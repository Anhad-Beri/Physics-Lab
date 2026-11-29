import { isStudent } from '../app/studentMode';
import { liveUi } from '../app/liveSetup';
import { background, BACKGROUND_LABELS, BACKGROUND_MODES } from '../app/segmentationSetup';
import { LAYOUTS } from '../render/layouts';
import { layoutName, LAYOUT_LABELS } from '../app/layoutSetup';
import { replaying } from '../app/replaySetup';
import { isDrawTool } from '../drawing/tools';
import { store } from '../core/store';
import { GRAVITY_PRESETS } from '../core/units';
import type { App } from '../app/App';
import { commandsVersion } from '../app/commands';
import { RecStatus } from './RecordingChrome';
import { SaveBadge } from './LessonLibrary';
import { StepIndicator } from './StepEditor';
import { PracticeRun } from './Rehearse';
import { rehearsal } from '../app/rehearseSetup';
import { notesPanelOpen } from '../app/notesSetup';
import { lessonSidebarOpen } from '../app/scenesSetup';
import { lesson, sceneIndex } from '../app/lessonSetup';
import { voiceState } from '../app/voiceSetup';
import { phoneUi } from '../app/phoneSetup';

interface BtnProps {
  app: App;
  cmd: string;
  icon: string;
  label?: string;
  pressed?: boolean;
  args?: Record<string, unknown>;
  disabled?: boolean;
}

/** Toolbar button bound to a named command; tooltip shows the shortcut. */
/** Teacher-only buttons, hidden in student play mode (spec 08 §3). */
const TEACHER_ONLY = new Set(['askDialog', 'library', 'mode', 'lessonSidebar', 'notes', 'record']);

function CmdButton({ app, cmd, icon, label, pressed, args, disabled }: BtnProps) {
  const def = app.commands.get(cmd);
  if (isStudent() && (!def || TEACHER_ONLY.has(cmd))) return null;
  const name = label ?? def?.label ?? cmd;
  const keys = def?.keys?.length ? ` (${def.keys.join(' / ')})` : '';
  return (
    <button
      type="button"
      class={pressed ? 'tb on' : 'tb'}
      title={name + keys}
      aria-label={name}
      aria-pressed={pressed === undefined ? undefined : pressed}
      data-cmd={cmd}
      disabled={!def || disabled}
      onClick={() => app.commands.run(cmd, args)}
    >
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}

/** ◀ 2 / 5 ▶ scene navigation (shown once a lesson has more than one scene). */
/** Layout menu (spec 07 §1): what the recording / output shows. */
function LayoutMenu({ app }: { app: App }) {
  return (
    <select
      class="tb-select"
      aria-label="Layout"
      title="Layout (what the recording shows)"
      value={layoutName.value}
      onChange={(e) => app.commands.run('layout', { layout: e.currentTarget.value })}
    >
      {LAYOUTS.map((n) => (
        <option key={n} value={n}>
          {LAYOUT_LABELS[n]}
        </option>
      ))}
    </select>
  );
}

/** Camera background menu (spec 07 §2). */
function BackgroundMenu({ app }: { app: App }) {
  return (
    <select
      class="tb-select"
      aria-label="Camera background"
      title="Camera background (blur, replace, remove)"
      value={background.value.mode}
      onChange={(e) => app.commands.run('background', { mode: e.currentTarget.value })}
    >
      {BACKGROUND_MODES.map((m) => (
        <option key={m} value={m}>
          {BACKGROUND_LABELS[m]}
        </option>
      ))}
    </select>
  );
}

function SceneNav({ app }: { app: App }) {
  const n = lesson.value?.scenes.length ?? 1;
  if (n < 2) return null;
  const i = sceneIndex.value;
  return (
    <span class="scene-nav" role="group" aria-label="Scenes">
      <CmdButton app={app} cmd="prev" icon="◀" label="Previous scene (←)" disabled={i === 0} />
      <span class="scene-count" aria-live="polite" title={lesson.value?.scenes[i]?.title}>
        {i + 1} / {n}
      </span>
      <CmdButton app={app} cmd="next" icon="▶" label="Next scene (→)" disabled={i === n - 1} />
    </span>
  );
}

/** Top toolbar (spec 07 §6). More buttons arrive with their features; missing commands are disabled. */
export function Toolbar({ app }: { app: App }) {
  void commandsVersion.value; // re-render when features register commands
  const paused = store.paused.value;
  const ts = store.timeScale.value;
  return (
    <nav class="toolbar" aria-label="Toolbar">
      <div class="tb-group">
        <CmdButton app={app} cmd="menu" icon="＋" label="Equip" />
        <SceneNav app={app} />
        {!isStudent() && <LayoutMenu app={app} />}
        {!isStudent() && <BackgroundMenu app={app} />}
        <StepIndicator />
        <CmdButton
          app={app}
          cmd="lessonSidebar"
          icon="🗂"
          label="Lesson scenes"
          pressed={lessonSidebarOpen.value}
        />
        <CmdButton app={app} cmd="notes" icon="📝" label="Speaker notes (N)" pressed={notesPanelOpen.value} />
        <CmdButton app={app} cmd="experiments" icon="🧪" label="Experiments" />
        <CmdButton
          app={app}
          cmd="tool"
          args={{ tool: 'draw' }}
          icon="✏️"
          label="Draw"
          pressed={isDrawTool(store.tool.value)}
        />
        <CmdButton
          app={app}
          cmd="tool"
          args={{ tool: 'measure' }}
          icon="📏"
          label="Measure"
          pressed={store.tool.value === 'measure'}
        />
      </div>
      <div class="tb-group">
        <label class="tb-select" title="Gravity">
          <span aria-hidden="true">🌍</span>
          <select
            aria-label="Gravity"
            value={store.gName.value}
            onChange={(e) => {
              const p = GRAVITY_PRESETS.find((x) => x.name === (e.target as HTMLSelectElement).value);
              if (p) app.setGravity(p.g, p.name);
            }}
          >
            {GRAVITY_PRESETS.map((p) => (
              <option value={p.name}>{p.name}</option>
            ))}
            {!GRAVITY_PRESETS.some((p) => p.name === store.gName.value) && (
              <option value={store.gName.value}>{store.gName.value}</option>
            )}
          </select>
        </label>
        <CmdButton app={app} cmd="air" icon="💨" label="Air resistance" pressed={store.air.value} />
        <CmdButton app={app} cmd="vectors" icon="➹" label="Vectors" pressed={store.vectors.value} />
      </div>
      <div class="tb-group">
        <CmdButton
          app={app}
          cmd="pause"
          icon={paused ? '▶' : '⏸'}
          label={paused ? 'Resume' : 'Pause'}
          pressed={paused}
        />
        <CmdButton app={app} cmd="slowmo" icon="🐢" label={`Slow motion (${ts}×)`} pressed={ts !== 1} />
        <CmdButton app={app} cmd="frameStep" icon="⏭" />
        <CmdButton app={app} cmd="replay" icon="⟲" label="Instant replay" pressed={replaying.value} />
        <CmdButton app={app} cmd="askDialog" icon="🗳" label="Ask" />
        <CmdButton app={app} cmd="undo" icon="↶" label="Undo" disabled={!store.canUndo.value} />
        <CmdButton app={app} cmd="redo" icon="↷" label="Redo" disabled={!store.canRedo.value} />
        <CmdButton app={app} cmd="reset" icon="⟳" label="Reset scene" />
        <CmdButton
          app={app}
          cmd="mode"
          icon={store.mode.value === 'edit' ? '✎' : '▶'}
          label={
            store.mode.value === 'edit'
              ? 'Edit mode (changes save the setup)'
              : 'Present mode (changes are temporary)'
          }
          pressed={store.mode.value === 'present'}
        />
      </div>
      <div class="tb-group right">
        {!isStudent() && <SaveBadge app={app} />}
        <CmdButton app={app} cmd="library" icon="📚" label="Lesson library" />
        <CmdButton app={app} cmd="share" icon="🔗" label="Share with students" />
        <CmdButton
          app={app}
          cmd="goLive"
          icon={liveUi.value.status === 'live' ? `🔴 ${liveUi.value.count}` : '🔴'}
          label={
            liveUi.value.status === 'live'
              ? `Live class: ${liveUi.value.count} student${liveUi.value.count === 1 ? '' : 's'}`
              : 'Go live to students'
          }
          pressed={liveUi.value.status === 'live'}
        />
        {!isStudent() && <RecStatus app={app} />}
        {!isStudent() && <PracticeRun app={app} />}
        {!rehearsal.value.on && (
          <CmdButton
            app={app}
            cmd="record"
            icon={store.recorder.value === 'recording' || store.recorder.value === 'paused' ? '■' : '●'}
            label={
              store.recorder.value === 'recording' || store.recorder.value === 'paused'
                ? 'Stop recording (F9)'
                : 'Record'
            }
            pressed={store.recorder.value === 'recording'}
          />
        )}
        <CmdButton
          app={app}
          cmd="phoneRemote"
          icon={phoneUi.value.count ? '📱✓' : '📱'}
          label={phoneUi.value.count ? 'Phone remote: connected' : 'Phone remote'}
          pressed={phoneUi.value.count > 0}
        />
        {voiceState.value.supported && (
          <CmdButton
            app={app}
            cmd="voice"
            icon="🎙"
            label={voiceState.value.listening ? 'Voice control: listening' : 'Voice control: off'}
            pressed={voiceState.value.listening}
          />
        )}
        <CmdButton app={app} cmd="settings" icon="⚙" label="Settings" />
        <CmdButton app={app} cmd="help" icon="?" label="Help" />
      </div>
    </nav>
  );
}
