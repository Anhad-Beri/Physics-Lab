import type { RecognizerCtor, RecognizerLike } from '../voice/voiceSource';
import { CaptionCollector } from './captions';

/**
 * Live captions recognizer (spec 06 §5): continuous with interim results, restarted when the browser
 * ends a session. `now()` is the recording time, so paused time is excluded automatically.
 */
export class LiveCaptions {
  readonly collector = new CaptionCollector();
  private rec: RecognizerLike | null = null;
  private on = false;
  /** Consecutive errors (no speech service, offline…): give up after 3 instead of restarting forever. */
  private fails = 0;
  /** Every final phrase (voice commands piggyback on it while captions run). */
  onFinal: (text: string) => void = () => undefined;
  /** Ignore results (e.g. while the take is paused). */
  muted = false;

  constructor(
    private readonly Ctor: RecognizerCtor | null,
    private readonly now: () => number,
    private lang = 'en-US',
  ) {}

  get supported(): boolean {
    return this.Ctor !== null;
  }
  get active(): boolean {
    return this.on;
  }

  start(lang = this.lang): boolean {
    if (!this.Ctor || this.on) return this.on;
    this.lang = lang;
    this.collector.clear();
    const r = new this.Ctor();
    r.continuous = true;
    r.interimResults = true;
    r.lang = lang;
    r.onresult = (e) => {
      this.fails = 0;
      if (this.muted) return;
      const t = this.now();
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          this.collector.final(text, t);
          if (text.trim()) this.onFinal(text.trim());
        } else this.collector.interim(text, t);
      }
    };
    r.onerror = (e) => {
      this.fails++;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture')
        this.stop();
    };
    r.onend = () => {
      if (this.on && this.rec === r && this.fails >= 3) {
        this.stop();
        return;
      }
      if (this.on && this.rec === r) {
        try {
          r.start();
        } catch {
          /* already started */
        }
      }
    };
    this.rec = r;
    this.on = true;
    this.fails = 0;
    try {
      r.start();
    } catch {
      this.on = false;
      this.rec = null;
    }
    return this.on;
  }

  stop(): void {
    this.on = false;
    const r = this.rec;
    this.rec = null;
    try {
      r?.stop();
    } catch {
      /* ignore */
    }
  }
}
