/**
 * Shared microphone (spec: one stream for sound rings, captions and recording). Consumers acquire and
 * release; the stream stops when nobody needs it.
 */
export class MicManager {
  stream: MediaStream | null = null;
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  state: 'off' | 'starting' | 'on' | 'denied' | 'error' = 'off';
  error: string | null = null;
  readonly td = new Float32Array(2048);
  readonly fd = new Float32Array(1024);
  private users = new Set<string>();
  private starting: Promise<boolean> | null = null;

  get on(): boolean {
    return this.state === 'on' && !!this.analyser;
  }

  async acquire(user: string): Promise<boolean> {
    this.users.add(user);
    if (this.on) return true;
    this.starting ??= this.start();
    const ok = await this.starting;
    this.starting = null;
    if (!ok) this.users.delete(user);
    return ok;
  }

  release(user: string): void {
    this.users.delete(user);
    if (this.users.size === 0) this.stop();
  }

  has(user: string): boolean {
    return this.users.has(user);
  }

  private async start(): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.state = 'error';
      this.error = 'Microphone API not available';
      return false;
    }
    this.state = 'starting';
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
      this.ctx = new AudioContext();
      if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.5;
      src.connect(this.analyser);
      this.state = 'on';
      this.error = null;
      return true;
    } catch (e) {
      const name = (e as DOMException)?.name;
      this.state = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error';
      this.error = (e as Error)?.message ?? String(e);
      this.stop();
      return false;
    }
  }

  stop(): void {
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    this.analyser = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    if (this.state === 'on' || this.state === 'starting') this.state = 'off';
  }

  /** Fill td/fd from the analyser. Returns false when the mic isn't running. */
  sample(): boolean {
    if (!this.analyser) return false;
    this.analyser.getFloatTimeDomainData(this.td);
    this.analyser.getFloatFrequencyData(this.fd);
    return true;
  }

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }
}
