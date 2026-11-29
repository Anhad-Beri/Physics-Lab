import type { OutputPreset } from './presets';
import type { RecordPipeline } from './recorder';
import type { FrameSource } from './encoderMp4';

const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export function pickWebmType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** MediaRecorder fallback (no WebCodecs): canvas.captureStream(30) + mic → WebM (spec 06 §3). */
export class WebmPipeline implements RecordPipeline {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private unsub: (() => void) | null = null;
  private type = 'video/webm';

  constructor(
    private d: {
      preset: OutputPreset;
      frames: FrameSource;
      audioTrack: () => MediaStreamTrack | null;
      onBlob?: (b: Blob) => void;
    },
  ) {}

  async start(): Promise<void> {
    const type = pickWebmType();
    if (!type) throw new Error('This browser cannot record video');
    this.type = type;
    this.d.frames.draw();
    // Redraw the output canvas every app frame; captureStream samples it at 30 fps.
    this.unsub = this.d.frames.subscribe(() => this.d.frames.draw());
    const stream = this.d.frames.canvas.captureStream(this.d.preset.fps);
    const a = this.d.audioTrack();
    if (a) stream.addTrack(a.clone());
    this.rec = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond: this.d.preset.videoBitrate,
      audioBitsPerSecond: 128_000,
    });
    this.rec.ondataavailable = (e) => {
      if (e.data.size) {
        this.chunks.push(e.data);
        this.d.onBlob?.(e.data);
      }
    };
    this.rec.start(2000);
  }

  pause(): void {
    if (this.rec?.state === 'recording') this.rec.pause();
  }

  resume(): void {
    if (this.rec?.state === 'paused') this.rec.resume();
  }

  stop(): Promise<{ blob: Blob | null; mime: string }> {
    this.unsub?.();
    const rec = this.rec;
    if (!rec || rec.state === 'inactive') return Promise.resolve({ blob: null, mime: this.type });
    return new Promise((res) => {
      rec.onstop = () => {
        rec.stream.getTracks().forEach((t) => t.stop());
        res({
          blob: new Blob(this.chunks, { type: this.type.split(';')[0] }),
          mime: this.type.split(';')[0],
        });
      };
      rec.stop();
    });
  }

  abort(): void {
    this.unsub?.();
    if (this.rec && this.rec.state !== 'inactive') {
      this.rec.ondataavailable = null;
      this.rec.stop();
      this.rec.stream.getTracks().forEach((t) => t.stop());
    }
    this.chunks = [];
  }
}
