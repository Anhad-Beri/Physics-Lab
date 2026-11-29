import { signal, computed } from '@preact/signals';
import type { ThingId } from './types';

export type ToolName =
  | 'grab'
  | 'draw'
  | 'measure'
  | 'solid'
  | 'shape'
  | 'chalk'
  | 'arrow'
  | 'laser'
  | 'container'
  | 'attach'
  | 'mirror'
  | 'barrier'
  | 'eraser';
export type AppMode = 'edit' | 'present';
export type InputMode = 'none' | 'camera' | 'mouse';
export type RecorderState =
  'idle' | 'preflight' | 'countdown' | 'recording' | 'paused' | 'finalizing' | 'review';

/** UI-relevant reactive state. Physics state lives in the world, not here. */
export const store = {
  selectedId: signal<ThingId | null>(null),
  hoverId: signal<ThingId | null>(null),
  tool: signal<ToolName>('grab'),
  mode: signal<AppMode>('edit'),
  inputMode: signal<InputMode>('none'),
  paused: signal(false),
  timeScale: signal(1),
  gestureLocked: signal(false),
  recorder: signal<RecorderState>('idle'),
  recordElapsed: signal(0),
  lessonTitle: signal('Untitled lesson'),
  sceneIndex: signal(0),
  sceneCount: signal(1),
  stepIndex: signal(-1),
  replaying: signal(false),
  /** Bumped whenever thing data changes so panels re-read props. */
  thingVersion: signal(0),
  g: signal(9.81),
  gName: signal('Earth'),
  air: signal(false),
  vectors: signal(false),
  sound: signal(false),
  canUndo: signal(false),
  canRedo: signal(false),
  saved: signal(true),
  fps: signal(60),
  blanked: signal(false),
  zoom: signal(1),
  perfMode: signal(false),
};

export const isRecording = computed(
  () => store.recorder.value === 'recording' || store.recorder.value === 'paused',
);

export function resetStore(): void {
  store.selectedId.value = null;
  store.hoverId.value = null;
  store.tool.value = 'grab';
  store.mode.value = 'edit';
  store.paused.value = false;
  store.timeScale.value = 1;
  store.gestureLocked.value = false;
  store.recorder.value = 'idle';
}
