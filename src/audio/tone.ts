/** Hard cap on the speaker's output gain (spec 01 §5.6: "volume capped"). */
export const TONE_MAX_GAIN = 0.12;

/** Gain for a 0–1 volume, never above the cap. */
export const toneGain = (volume: number): number => Math.max(0, Math.min(1, volume)) * TONE_MAX_GAIN;

/** One WebAudio sine oscillator, created lazily on the first audible request. */
export class Tone {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  playing = false;

  set(on: boolean, hz: number, volume: number): void {
    if (!on) {
      if (this.playing && this.gain && this.ctx)
        this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      this.playing = false;
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(this.ctx.destination);
      this.osc = this.ctx.createOscillator();
      this.osc.type = 'sine';
      this.osc.connect(this.gain);
      this.osc.start();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    const t = this.ctx.currentTime;
    this.osc!.frequency.setTargetAtTime(hz, t, 0.02);
    this.gain!.gain.setTargetAtTime(toneGain(volume), t, 0.03);
    this.playing = true;
  }

  dispose(): void {
    this.set(false, 0, 0);
    void this.ctx?.close();
    this.ctx = null;
    this.osc = null;
    this.gain = null;
  }
}
