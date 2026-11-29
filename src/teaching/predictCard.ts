/** Predict-then-reveal cards (spec 04 §8). Pure state; the app wires pause/resume and drawing. */
export interface PredictCard {
  id: string;
  question: string;
  /** 2–4 options. */
  options: string[];
  /** Index of the correct option, if any. */
  answer?: number;
  autoPause: boolean;
  /** Optional "think…" countdown (5–30 s). */
  thinkSeconds?: number;
}

export type CardPhase = 'hidden' | 'asking' | 'revealed' | 'answered';

export const LETTERS = ['A', 'B', 'C', 'D'];

export interface CardHost {
  isPaused(): boolean;
  pause(): void;
  resume(): void;
}

export class CardController {
  card: PredictCard | null = null;
  phase: CardPhase = 'hidden';
  /** Real ms when the card was shown (countdown ring). */
  shownAt = 0;
  /** Student vote tallies per option (live mode hook, spec 08 §4). */
  votes: number[] | null = null;
  /** The option the student picked (student play mode), else null. */
  chosen: number | null = null;
  private wasPaused = false;

  constructor(private host: CardHost) {}

  /** Show a card: pauses (if autoPause), dims, starts the think countdown. */
  show(card: PredictCard, now: number): void {
    this.card = card;
    this.phase = 'asking';
    this.shownAt = now;
    this.votes = null;
    this.chosen = null;
    this.wasPaused = this.host.isPaused();
    if (card.autoPause) this.host.pause();
  }

  /**
   * Reveal: asking → revealed (card to the corner, sim resumes);
   * revealed → answered (✔ on the correct option). Returns the new phase.
   */
  reveal(): CardPhase {
    if (this.phase === 'asking') {
      this.phase = 'revealed';
      if (this.card?.autoPause && !this.wasPaused) this.host.resume();
    } else if (this.phase === 'revealed') {
      this.phase = 'answered';
    }
    return this.phase;
  }

  /** The experiment has ended (the teacher paused after the reveal): show the answer. */
  experimentEnded(): void {
    if (this.phase === 'revealed') this.phase = 'answered';
  }

  hide(): void {
    const asking = this.phase === 'asking';
    this.card = null;
    this.phase = 'hidden';
    this.votes = null;
    this.chosen = null;
    // Dismissing an unrevealed card gives the sim back as it was.
    if (asking && !this.wasPaused) this.host.resume();
  }

  setVotes(counts: number[]): void {
    if (!this.card) return;
    this.votes = this.card.options.map((_, i) => Math.max(0, Math.round(counts[i] ?? 0)));
  }

  /** Fraction of the think countdown left (1 → 0), or null when there is none. */
  thinkLeft(now: number): number | null {
    const s = this.card?.thinkSeconds;
    if (!s || this.phase !== 'asking') return null;
    return Math.max(0, 1 - (now - this.shownAt) / (s * 1000));
  }
}

/** Build a card from `ask` command parts (answers marked with *; the first marked one counts). */
export function cardFromAsk(
  id: string,
  question: string,
  options: string[],
  correct: number[] = [],
  thinkSeconds?: number,
): PredictCard | null {
  const opts = options
    .map((o) => o.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (!question.trim() || opts.length < 2) return null;
  const answer = correct.find((i) => i >= 0 && i < opts.length);
  return {
    id,
    question: question.trim(),
    options: opts,
    ...(answer !== undefined ? { answer } : {}),
    autoPause: true,
    ...(thinkSeconds ? { thinkSeconds: Math.max(5, Math.min(30, thinkSeconds)) } : {}),
  };
}
