import type { App } from '../app/App';
import { MicManager } from '../media/mic';
import { Compositor } from './compositor';
import { Mp4Pipeline, webCodecsAvailable, type FrameSource, type Mp4Deps } from './encoderMp4';
import { OUTPUT_PRESETS, type OutputPreset } from './presets';
import type { RecordOptions, RecordPipeline } from './recorder';
import { WebmPipeline } from './webmPipeline';

export type PipelineKind = 'mp4' | 'webm';

export interface AppPipelineOpts {
  /** Force a kind (tests, settings); default: MP4 when WebCodecs exists. */
  force?: PipelineKind;
  onData?: Mp4Deps['onData'];
  onChunk?: Mp4Deps['onChunk'];
}

/**
 * The app's recording pipeline: builds the compositor at the preset size, takes the shared mic and
 * picks WebCodecs MP4 or the MediaRecorder WebM fallback.
 */
export class AppPipeline implements RecordPipeline {
  kind: PipelineKind = 'mp4';
  inner: RecordPipeline | null = null;
  compositor: Compositor | null = null;
  preset: OutputPreset | null = null;
  private subs = new Set<(now: number) => void>();
  private hook = (now: number) => {
    for (const s of this.subs) s(now);
  };
  private micHeld = false;

  constructor(
    private app: App,
    private opts: AppPipelineOpts = {},
  ) {}

  async start(o: RecordOptions): Promise<void> {
    const app = this.app;
    this.preset = OUTPUT_PRESETS[o.preset] ?? OUTPUT_PRESETS['720p'];
    this.compositor = new Compositor(app, this.preset.width, this.preset.height);
    this.compositor.layout = o.preset === 'vertical' ? 'vertical' : o.layout;
    const comp = this.compositor;
    const frames: FrameSource = {
      canvas: comp.canvas,
      draw: () => comp.draw(),
      subscribe: (cb) => {
        this.subs.add(cb);
        return () => this.subs.delete(cb);
      },
    };
    app.hooks.output.push(this.hook);
    const mic = app.mic ?? (app.mic = new MicManager());
    this.micHeld = await mic.acquire('record');
    if (!this.micHeld) app.toast('🎤 No microphone: recording video without sound', 'warn');
    const audioTrack = () => mic.stream?.getAudioTracks()[0] ?? null;
    this.kind = this.opts.force ?? (webCodecsAvailable() ? 'mp4' : 'webm');
    this.inner =
      this.kind === 'mp4'
        ? new Mp4Pipeline({
            preset: this.preset,
            frames,
            audioTrack,
            now: () => performance.now(),
            onData: this.opts.onData,
            onChunk: this.opts.onChunk,
          })
        : new WebmPipeline({ preset: this.preset, frames, audioTrack });
    try {
      await this.inner.start(o);
    } catch (e) {
      // MP4 failed (no H.264 encoder): fall back to WebM once.
      if (this.kind === 'mp4' && !this.opts.force) {
        console.warn('[record] MP4 unavailable, using WebM', e);
        this.kind = 'webm';
        this.inner = new WebmPipeline({ preset: this.preset, frames, audioTrack });
        await this.inner.start(o);
      } else {
        this.cleanup();
        throw e;
      }
    }
  }

  pause(): void {
    this.inner?.pause();
  }

  resume(): void {
    this.inner?.resume();
  }

  async stop(): Promise<{ blob: Blob | null; mime: string }> {
    try {
      return (await this.inner?.stop()) ?? { blob: null, mime: 'video/mp4' };
    } finally {
      this.cleanup();
    }
  }

  abort(): void {
    this.inner?.abort();
    this.cleanup();
  }

  private cleanup(): void {
    const i = this.app.hooks.output.indexOf(this.hook);
    if (i >= 0) this.app.hooks.output.splice(i, 1);
    this.subs.clear();
    if (this.micHeld) this.app.mic?.release('record');
    this.micHeld = false;
  }
}
