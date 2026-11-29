/**
 * Live votes (spec 08 §4): one vote per student, changeable until the reveal; the host tallies them
 * for the card on screen. A student who leaves takes their vote with them.
 */
export class VoteBox {
  private votes = new Map<string, { card: string; option: number }>();

  /** Record a vote; false when it does not count (wrong card, voting closed, bad option). */
  vote(who: string, card: string, option: number, open: { card: string; options: number } | null): boolean {
    if (!open || open.card !== card || option < 0 || option >= open.options) return false;
    this.votes.set(who, { card, option });
    return true;
  }

  remove(who: string): boolean {
    return this.votes.delete(who);
  }

  /** Counts per option for a card. */
  tally(card: string, options: number): number[] {
    const out = new Array<number>(options).fill(0);
    for (const v of this.votes.values()) if (v.card === card && v.option < options) out[v.option]++;
    return out;
  }

  clear(): void {
    this.votes.clear();
  }

  get size(): number {
    return this.votes.size;
  }
}
