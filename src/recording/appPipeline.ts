import type { App } from '../app/App';
import { MicManager } from '../media/mic';
import { Compositor } from './compositor';
import { Mp4Pipeline, webCodecsAvailable, type FrameSource, type Mp4Deps } from './encoderMp4';
import { OUTPUT_PRESETS, type OutputPreset } from './presets';
import type { RecordOptions, RecordPipeline } from './recorder';
import { WebmPipeline } from './webmPipeline';
import { lowSpace, type ChunkStore } from './chunkStore';

export type PipelineKind = 'mp4' | 'webm';

export interface AppPipelineOpts {
  /** Force a kind (tests, settings); default: MP4 when WebCodecs exists. */
  force?: PipelineKind;
  onData?: Mp4Deps['onData'];
  onChunk?: Mp4Deps['onChunk'];
  /** Crash-safe persistence (spec 06 §4). */
  store?: ChunkStore | null;
  /** Recorded time so far (for the stored duration). */
  elapsed?: () => number;
}

const FLUSH_MS = 2000;
const SPACE_CHECK_MS = 30000;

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
    this.persistTick(now);
  };
  private micHeld = false;
  private lastFlush = 0;
  private lastSpace = 0;
  private webmPos = 0;
  private webmChain: Promise<void> = Promise.resolve();
  private recId = '';

  private persistTick(now: number): void {
    const st = this.opts.store;
    if (!st) return;
    if (now - this.lastFlush >= FLUSH_MS) {
      this.lastFlush = now;
      void st.flush(this.opts.elapsed?.()).catch((e) => console.warn('[record] flush failed', e));
    }
    if (now - this.lastSpace >= SPACE_CHECK_MS) {
      this.lastSpace = now;
      void navigator.storage?.estimate?.().then((e) => {
        const l = lowSpace(e);
        if (l === 'low') this.app.toast('💾 Less than 1 GB free: long recordings may not fit', 'warn');
        if (l === 'critical') this.app.toast('💾 Almost out of space: stop soon to keep your take', 'warn');
      });
    }
  }

  private async beginStore(mime: string, preset: string): Promise<void> {
    const st = this.opts.store;
    if (!st) return;
    this.recId = `rec-${Date.now().toString(36)}`;
    this.webmPos = 0;
    await st
      .begin({ id: this.recId, startedAt: Date.now(), mime, preset })
      .catch((e) => console.warn('[record] storage unavailable', e));
  }

  constructor(
    private app: App,
    private opts: AppPipelineOpts = {},
  ) {}

  async start(o: RecordOptions): Promise<void> {
    const app = this.app;
    this.preset = OUTPUT_PRESETS[o.preset] ?? OUTPUT_PRESETS['720p'];
    this.compositor = new Compositor(app, this.preset.width, this.preset.height);
    // The vertical preset forces the vertical layout; otherwise the output follows the app's layout
    // (the preflight's choice is applied to the app so the preview matches).
    this.compositor.layout = o.preset === 'vertical' ? 'vertical' : null;
    if (o.preset !== 'vertical' && o.layout && app.commands.has('layout'))
      app.commands.run('layout', { layout: o.layout });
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
    void navigator.storage?.persist?.().catch(() => false);
    const st = this.opts.store;
    const onData = (data: Uint8Array, pos: number) => {
      st?.addPart(data, pos);
      this.opts.onData?.(data, pos);
    };
    const onChunk: Mp4Deps['onChunk'] = (kind, c, meta) => {
      st?.addChunk(kind, c, meta);
      this.opts.onChunk?.(kind, c, meta);
    };
    const onBlob = (b: Blob) => {
      this.webmChain = this.webmChain.then(async () => {
        const d = new Uint8Array(await b.arrayBuffer());
        st?.addPart(d, this.webmPos);
        this.webmPos += d.length;
      });
    };
    const webm = () => new WebmPipeline({ preset: this.preset!, frames, audioTrack, onBlob });
    await this.beginStore(this.kind === 'mp4' ? 'video/mp4' : 'video/webm', o.preset);
    this.inner =
      this.kind === 'mp4'
        ? new Mp4Pipeline({
            preset: this.preset,
            frames,
            audioTrack,
            now: () => performance.now(),
            onData,
            onChunk,
          })
        : webm();
    try {
      await this.inner.start(o);
    } catch (e) {
      // MP4 failed (no H.264 encoder): fall back to WebM once.
      if (this.kind === 'mp4' && !this.opts.force) {
        console.warn('[record] MP4 unavailable, using WebM', e);
        this.kind = 'webm';
        if (st && this.recId) await st.discard(this.recId).catch(() => {});
        await this.beginStore('video/webm', o.preset);
        this.inner = webm();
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
      const out = (await this.inner?.stop()) ?? { blob: null, mime: 'video/mp4' };
      await this.webmChain;
      await this.opts.store
        ?.finish(out.blob, this.opts.elapsed?.() ?? 0)
        .catch((e) => console.warn('[record] save failed', e));
      return out;
    } finally {
      this.cleanup();
    }
  }

  abort(): void {
    this.inner?.abort();
    if (this.recId) void this.opts.store?.discard(this.recId).catch(() => {});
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
