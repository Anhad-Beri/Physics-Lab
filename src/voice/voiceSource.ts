/** Minimal Web Speech recognizer surface (so tests can inject a fake). */
export interface RecognizerLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
export type RecognizerCtor = new () => RecognizerLike;

/** The browser's SpeechRecognition constructor, or null where unsupported. */
export function speechCtor(
  w: unknown = typeof window !== 'undefined' ? window : undefined,
): RecognizerCtor | null {
  const g = w as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor } | undefined;
  return g?.SpeechRecognition ?? g?.webkitSpeechRecognition ?? null;
}

/**
 * Voice source (spec 05 §9): continuous recognition, final results only, restarted when the browser
 * ends a session while still enabled. Errors that need the user (mic blocked) stop it.
 */
export class VoiceSource {
  private rec: RecognizerLike | null = null;
  private on = false;
  /** Consecutive errors (no speech service, offline…): give up after 3 instead of restarting forever. */
  private fails = 0;
  onText: (text: string) => void = () => undefined;
  onFatal: (error: string) => void = () => undefined;

  constructor(
    private readonly Ctor: RecognizerCtor | null,
    private lang = 'en-US',
  ) {}

  get supported(): boolean {
    return this.Ctor !== null;
  }
  get active(): boolean {
    return this.on;
  }

  setLang(lang: string): void {
    this.lang = lang;
    if (this.rec) this.rec.lang = lang;
  }

  start(): boolean {
    if (!this.Ctor || this.on) return this.on;
    const r = new this.Ctor();
    r.continuous = true;
    r.interimResults = false;
    r.lang = this.lang;
    r.onresult = (e) => {
      this.fails = 0;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal && res[0]) this.onText(res[0].transcript.trim());
      }
    };
    r.onerror = (e) => {
      this.fails++;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
        this.stop();
        this.onFatal(e.error);
      }
    };
    r.onend = () => {
      // Browsers end sessions after silence; keep listening while enabled.
      if (this.on && this.rec === r && this.fails >= 3) {
        this.stop();
        this.onFatal('network');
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
