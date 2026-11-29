import './shell.css';
import { render } from 'preact';
import { effect } from '@preact/signals';
import { sidebarVisible } from '../app/presentKeys';
import type { App } from '../app/App';
import { Toolbar } from './Toolbar';
import { PropsPanel } from './PropsPanel';
import { Toasts } from './Toasts';
import { CommandBar } from './CommandBar';
import { StartScreen } from './StartScreen';
import { SettingsDialog } from './SettingsDialog';
import { HelpDialog } from './HelpDialog';
import { AskDialog } from './AskDialog';
import { LessonSidebar } from './LessonSidebar';
import { LessonLibrary } from './LessonLibrary';
import { NotesPanel, Teleprompter } from './Notes';
import { ImportDialog } from './ImportDialog';
import { RehearsalSummaryDialog } from './Rehearse';
import { Preflight } from './Preflight';
import { ObsGuide } from './ObsGuide';
import { RecordingChrome } from './RecordingChrome';
import { RecoveryDialog } from './RecoveryDialog';
import { ReviewDialog } from './ReviewDialog';
import { Banner } from './Banner';
import { Onboarding } from './Onboarding';
import { DrawToolbar } from './DrawToolbar';
import { MeasureToolbar } from './MeasureToolbar';
import { SnapChip } from './SnapChip';
import { VoiceChip } from './VoiceChip';
import { PhoneRemoteDialog } from './PhoneRemoteDialog';
import { TrimDialog } from './TrimDialog';
import { ThumbnailDialog } from './ThumbnailDialog';
import { ExportDialog } from './ExportDialog';
import { Scrubber } from './Scrubber';
import { StopwatchControls } from './StopwatchControls';
import { installFocusTrap } from './focusTrap';
import { StudentPanel } from './StudentPanel';
import { ShareDialog } from './ShareDialog';
import { LiveDialog } from './LiveDialog';
import { AiQuizDialog } from './AiQuizDialog';

export interface UiSlots {
  top: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
  bottom: HTMLElement;
  layer: HTMLElement;
}

/** Mount the HTML UI around the stage (never recorded). */
export function mountUi(app: App, slots: UiSlots, opts: { start: boolean; student?: boolean }): void {
  installFocusTrap();
  if (opts.student) return mountStudentUi(app, slots);
  render(<Toolbar app={app} />, slots.top);
  render(<PropsPanel app={app} />, slots.right);
  render(
    <>
      <LessonSidebar app={app} />
      <DrawToolbar app={app} />
      <MeasureToolbar app={app} />
    </>,
    slots.left,
  );
  effect(() => {
    slots.right.hidden = !sidebarVisible.value;
  });
  render(<CommandBar app={app} />, slots.bottom);
  render(
    <>
      <Toasts bus={app.bus} />
      <Banner app={app} />
      <Onboarding app={app} />
      <SettingsDialog app={app} />
      <HelpDialog app={app} />
      <AskDialog app={app} />
      <LessonLibrary app={app} />
      <NotesPanel app={app} />
      <ImportDialog app={app} />
      <RehearsalSummaryDialog app={app} />
      <Teleprompter />
      <Preflight app={app} />
      <ObsGuide app={app} />
      <RecordingChrome />
      <SnapChip />
      <VoiceChip />
      <PhoneRemoteDialog app={app} />
      <Scrubber app={app} />
      <StopwatchControls app={app} />
      <RecoveryDialog app={app} />
      <ReviewDialog app={app} />
      <TrimDialog app={app} />
      <ThumbnailDialog app={app} />
      <ExportDialog app={app} />
      <ShareDialog app={app} />
      <LiveDialog app={app} />
      <AiQuizDialog app={app} />
      {opts.start && <StartScreen app={app} />}
    </>,
    slots.layer,
  );
}

/** Student play mode (spec 08 §3): the same stage and tools, none of the teacher's recording UI. */
function mountStudentUi(app: App, slots: UiSlots): void {
  render(<Toolbar app={app} />, slots.top);
  render(<PropsPanel app={app} />, slots.right);
  render(
    <>
      <StudentPanel app={app} />
      <DrawToolbar app={app} />
      <MeasureToolbar app={app} />
    </>,
    slots.left,
  );
  effect(() => {
    slots.right.hidden = !sidebarVisible.value;
  });
  render(<CommandBar app={app} />, slots.bottom);
  render(
    <>
      <Toasts bus={app.bus} />
      <Banner app={app} />
      <SettingsDialog app={app} />
      <HelpDialog app={app} />
      <SnapChip />
      <Scrubber app={app} />
      <StopwatchControls app={app} />
    </>,
    slots.layer,
  );
}
