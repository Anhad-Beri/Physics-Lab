import { Muxer, StreamTarget } from 'mp4-muxer';
import { AUDIO_BITRATE, AVC_CODECS, type OutputPreset } from './presets';
import type { RecordOptions, RecordPipeline } from './recorder';

/** Frame source: the compositor canvas, redrawn by the app loop; `subscribe` fires once per app frame. */
export interface FrameSource {
  canvas: HTMLCanvasElement;
  /** Redraw the output canvas (called right before a frame is captured). */
  draw(): void;
  subscribe(cb: (nowMs: number) => void): () => void;
}

export interface Mp4Deps {
  preset: OutputPreset;
  frames: FrameSource;
  /** Mic track (shared mic); null → video only. */
  audioTrack: () => MediaStreamTrack | null;
  now: () => number;
  /** Receives every muxer write (fragmented MP4 is written sequentially): crash-safe persistence (T035). */
  onData?: (data: Uint8Array, position: number) => void;
  /** Encoded chunks (trim / recovery, T035/T0xx). */
  onChunk?: (
    kind: 'video' | 'audio',
    chunk: EncodedVideoChunk | EncodedAudioChunk,
    meta?: EncodedVideoChunkMetadata | EncodedAudioChunkMetadata,
  ) => void;
}

export function webCodecsAvailable(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof (globalThis as { MediaStreamTrackProcessor?: unknown }).MediaStreamTrackProcessor !== 'undefined'
  );
}

/** Pick the first supported H.264 config (High → Baseline). */
export async function pickVideoConfig(p: OutputPreset): Promise<VideoEncoderConfig | null> {
  for (const codec of AVC_CODECS) {
    const cfg: VideoEncoderConfig = {
      codec,
      width: p.width,
      height: p.height,
      bitrate: p.videoBitrate,
      framerate: p.fps,
      latencyMode: 'realtime',
      avc: { format: 'avc' },
    };
    try {
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

/** AAC if the browser can encode it, else Opus (both mux into MP4). */
export async function pickAudioConfig(
  sampleRate: number,
): Promise<{ cfg: AudioEncoderConfig; codec: 'aac' | 'opus' } | null> {
  const tries: [string, 'aac' | 'opus'][] = [
    ['mp4a.40.2', 'aac'],
    ['opus', 'opus'],
  ];
  for (const [codec, kind] of tries) {
    const cfg: AudioEncoderConfig = { codec, sampleRate, numberOfChannels: 1, bitrate: AUDIO_BITRATE };
    try {
      if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, codec: kind };
    } catch {
      /* next */
    }
  }
  return null;
}

/** Downmix any AudioData to mono f32-planar with a new timestamp (µs). */
function toMono(d: AudioData, timestamp: number): AudioData {
  const n = d.numberOfFrames;
  const ch = d.numberOfChannels;
  const mono = new Float32Array(n);
  const tmp = new Float32Array(n);
  for (let c = 0; c < ch; c++) {
    d.copyTo(tmp, { planeIndex: c, format: 'f32-planar' });
    for (let i = 0; i < n; i++) mono[i] += tmp[i] / ch;
  }
  return new AudioData({
    format: 'f32-planar',
    sampleRate: d.sampleRate,
    numberOfFrames: n,
    numberOfChannels: 1,
    timestamp,
    data: mono,
  });
}

interface TrackReader {
  read(): Promise<ReadableStreamReadResult<AudioData>>;
  cancel(): Promise<void>;
}

/**
 * WebCodecs → fragmented MP4 (spec 06 §3): H.264 with a keyframe every second, AAC/Opus mono 128 kbps.
 * Pause keeps one file: media timestamps only advance while recording (no gap on resume).
 */
export class Mp4Pipeline implements RecordPipeline {
  private muxer: Muxer<StreamTarget> | null = null;
  private venc: VideoEncoder | null = null;
  private aenc: AudioEncoder | null = null;
  private reader: TrackReader | null = null;
  private parts: { data: Uint8Array; pos: number }[] = [];
  private unsub: (() => void) | null = null;
  private paused = false;
  private activeUs = 0;
  private lastNow = 0;
  private nextFrameUs = 0;
  private lastKeyUs = -Infinity;
  private audioSamples = 0;
  private audioRate = 48000;
  private error: Error | null = null;
  stats = { frames: 0, dropped: 0, audioChunks: 0, videoChunks: 0, codec: '', audioCodec: '' };

  constructor(private d: Mp4Deps) {}

  async start(_opts: RecordOptions): Promise<void> {
    const p = this.d.preset;
    const vcfg = await pickVideoConfig(p);
    if (!vcfg) throw new Error('This browser cannot encode H.264 video');
    this.stats.codec = vcfg.codec;

    // Audio: read the first AudioData to learn the real sample rate before configuring the muxer.
    const track = this.d.audioTrack();
    let first: AudioData | null = null;
    let acfg: Awaited<ReturnType<typeof pickAudioConfig>> = null;
    if (track) {
      const Proc = (
        globalThis as unknown as {
          MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => {
            readable: ReadableStream<AudioData>;
          };
        }
      ).MediaStreamTrackProcessor;
      this.reader = new Proc({ track: track.clone() }).readable.getReader();
      const r = await Promise.race([
        this.reader.read(),
        new Promise<null>((res) => setTimeout(() => res(null), 1500)),
      ]);
      if (r && !r.done && r.value) {
        first = r.value;
        this.audioRate = first.sampleRate;
        acfg = await pickAudioConfig(this.audioRate);
      }
      if (!acfg) {
        first?.close();
        first = null;
        await this.reader.cancel().catch(() => {});
        this.reader = null;
      }
    }
    this.stats.audioCodec = acfg?.codec ?? 'none';

    this.muxer = new Muxer({
      target: new StreamTarget({
        onData: (data, pos) => {
          const copy = data.slice();
          this.parts.push({ data: copy, pos });
          this.d.onData?.(copy, pos);
        },
      }),
      video: { codec: 'avc', width: p.width, height: p.height },
      audio: acfg ? { codec: acfg.codec, numberOfChannels: 1, sampleRate: this.audioRate } : undefined,
      fastStart: 'fragmented',
      firstTimestampBehavior: 'offset',
      minFragmentDuration: 1,
    });

    this.venc = new VideoEncoder({
      output: (chunk, meta) => {
        this.stats.videoChunks++;
        this.muxer?.addVideoChunk(chunk, meta);
        this.d.onChunk?.('video', chunk, meta);
      },
      error: (e) => (this.error = e),
    });
    this.venc.configure(vcfg);

    if (acfg && this.reader) {
      this.aenc = new AudioEncoder({
        output: (chunk, meta) => {
          this.stats.audioChunks++;
          this.muxer?.addAudioChunk(chunk, meta);
          this.d.onChunk?.('audio', chunk, meta);
        },
        error: (e) => (this.error = e),
      });
      this.aenc.configure(acfg.cfg);
      if (first) this.encodeAudio(first);
      void this.pumpAudio();
    }

    this.lastNow = this.d.now();
    this.unsub = this.d.frames.subscribe((now) => this.onFrame(now));
    this.onFrame(this.lastNow, true);
  }

  private encodeAudio(data: AudioData): void {
    if (this.paused || !this.aenc || this.aenc.state !== 'configured') {
      data.close();
      return;
    }
    // Continuous sample clock: no gap across pauses.
    const ts = Math.round((this.audioSamples / this.audioRate) * 1e6);
    this.audioSamples += data.numberOfFrames;
    const mono = toMono(data, ts);
    data.close();
    this.aenc.encode(mono);
    mono.close();
  }

  private async pumpAudio(): Promise<void> {
    const r = this.reader;
    while (r && this.reader === r) {
      const { value, done } = await r.read().catch(() => ({ value: undefined, done: true }));
      if (done || !value) break;
      if (this.reader !== r) {
        value.close();
        break;
      }
      this.encodeAudio(value);
    }
  }

  private onFrame(now: number, force = false): void {
    const dt = Math.max(0, now - this.lastNow);
    this.lastNow = now;
    if (this.paused || !this.venc) return;
    this.activeUs += dt * 1000;
    if (!force && this.activeUs < this.nextFrameUs) return;
    const frameUs = 1e6 / this.d.preset.fps;
    // Drop rather than block when the encoder is behind.
    if (this.venc.encodeQueueSize > 4) {
      this.stats.dropped++;
      this.nextFrameUs = this.activeUs + frameUs;
      return;
    }
    this.d.frames.draw();
    const ts = Math.round(this.activeUs);
    const frame = new VideoFrame(this.d.frames.canvas, { timestamp: ts, duration: Math.round(frameUs) });
    const keyFrame = ts - this.lastKeyUs >= 1e6;
    if (keyFrame) this.lastKeyUs = ts;
    this.venc.encode(frame, { keyFrame });
    frame.close();
    this.stats.frames++;
    this.nextFrameUs = Math.max(this.nextFrameUs + frameUs, this.activeUs + frameUs * 0.5);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.lastNow = this.d.now();
    this.paused = false;
    this.lastKeyUs = -Infinity; // start the resumed part on a keyframe
  }

  async stop(): Promise<{ blob: Blob | null; mime: string }> {
    this.unsub?.();
    this.unsub = null;
    const r = this.reader;
    this.reader = null;
    await r?.cancel().catch(() => {});
    if (this.venc?.state === 'configured') await this.venc.flush();
    if (this.aenc?.state === 'configured') await this.aenc.flush();
    this.venc?.close();
    this.aenc?.close();
    this.muxer?.finalize();
    if (this.error) console.warn('[record] encoder error', this.error);
    return { blob: assemble(this.parts, 'video/mp4'), mime: 'video/mp4' };
  }

  abort(): void {
    this.unsub?.();
    void this.reader?.cancel().catch(() => {});
    this.reader = null;
    try {
      this.venc?.close();
      this.aenc?.close();
    } catch {
      /* already closed */
    }
    this.parts = [];
  }
}

/** Assemble muxer writes (by position) into one Blob. */
export function assemble(parts: { data: Uint8Array; pos: number }[], type: string): Blob {
  let end = 0;
  for (const p of parts) end = Math.max(end, p.pos + p.data.length);
  const sequential = parts.every((p, i) => i === 0 || p.pos === parts[i - 1].pos + parts[i - 1].data.length);
  if (sequential && (parts[0]?.pos ?? 0) === 0)
    return new Blob(
      parts.map((p) => p.data as BlobPart),
      { type },
    );
  const buf = new Uint8Array(end);
  for (const p of parts) buf.set(p.data, p.pos);
  return new Blob([buf], { type });
}
