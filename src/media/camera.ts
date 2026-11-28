/** Shared webcam stream + <video> element (hand tracking, background, compositor, segmentation). */
export class CameraManager {
  readonly video: HTMLVideoElement;
  stream: MediaStream | null = null;
  deviceId: string | null = null;
  state: 'off' | 'starting' | 'on' | 'denied' | 'error' = 'off';
  error: string | null = null;
  private endedHandlers: (() => void)[] = [];

  constructor(video?: HTMLVideoElement) {
    this.video = video ?? document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.className = 'cam';
  }

  get ready(): boolean {
    return this.state === 'on' && this.video.readyState >= 2 && this.video.videoWidth > 0;
  }

  get size(): { w: number; h: number } {
    return { w: this.video.videoWidth || 1280, h: this.video.videoHeight || 720 };
  }

  async start(deviceId?: string): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.state = 'error';
      this.error = 'Camera API not available (needs https or localhost)';
      return false;
    }
    this.stop();
    this.state = 'starting';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
          ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
        },
        audio: false,
      });
      this.stream = stream;
      this.deviceId = deviceId ?? stream.getVideoTracks()[0]?.getSettings().deviceId ?? null;
      this.video.srcObject = stream;
      for (const t of stream.getVideoTracks()) t.addEventListener('ended', () => this.onEnded());
      await this.video.play().catch(() => {});
      await new Promise<void>((resolve) => {
        if (this.video.readyState >= 2) return resolve();
        const done = () => resolve();
        this.video.addEventListener('loadeddata', done, { once: true });
        setTimeout(done, 4000);
      });
      this.state = 'on';
      this.error = null;
      return true;
    } catch (e) {
      const name = (e as DOMException)?.name;
      this.state = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error';
      this.error = (e as Error)?.message ?? String(e);
      return false;
    }
  }

  stop(): void {
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    this.video.srcObject = null;
    if (this.state === 'on' || this.state === 'starting') this.state = 'off';
  }

  onEnd(h: () => void): void {
    this.endedHandlers.push(h);
  }

  private onEnded(): void {
    this.state = 'error';
    this.error = 'Camera disconnected';
    for (const h of this.endedHandlers) h();
  }

  static async listDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  }
}

/** Cover-fit a video (vw×vh) into a target (tw×th): scale and offsets. */
export function coverFit(
  vw: number,
  vh: number,
  tw: number,
  th: number,
): { s: number; ox: number; oy: number } {
  const s = Math.max(tw / vw, th / vh);
  return { s, ox: (tw - vw * s) / 2, oy: (th - vh * s) / 2 };
}

/** Normalised video coords (0–1) → stage coords for a cover-fit, optionally mirrored, camera. */
export function videoToStage(
  nx: number,
  ny: number,
  video: { w: number; h: number },
  stage: { w: number; h: number },
  mirror = true,
): { x: number; y: number } {
  const f = coverFit(video.w, video.h, stage.w, stage.h);
  const u = mirror ? 1 - nx : nx;
  return { x: u * video.w * f.s + f.ox, y: ny * video.h * f.s + f.oy };
}
