import type { GestureRecognizer, RecognizerStage } from '../gestureRecognizer';
import type { GestureEvent, HandFrame } from '../types';

/**
 * Two-hand pairing (spec 02 §4.2): two hands (not the mouse) that start pinching within
 * twoHandWindowMs of each other → twoHandStart; twoHandUpdate every frame while both pinch;
 * twoHandEnd when either lets go or is lost. Points are the hands' current cursors.
 */
export class TwoHandStage implements RecognizerStage {
  readonly name = 'twoHand';
  active: [string, string] | null = null;
  private last: { a: HandFrame['cursor']; b: HandFrame['cursor'] } | null = null;

  update(r: GestureRecognizer, frames: HandFrame[], now: number, out: GestureEvent[]): void {
    const s = r.settings;
    const byId = new Map(frames.map((f) => [f.id, f]));
    if (this.active) {
      const [ia, ib] = this.active;
      const fa = byId.get(ia);
      const fb = byId.get(ib);
      const ha = r.hands.get(ia);
      const hb = r.hands.get(ib);
      const still =
        !r.locked &&
        fa &&
        fb &&
        ha?.pinching &&
        hb?.pinching &&
        r.isPinching(fa, true) &&
        r.isPinching(fb, true);
      if (!still) {
        const a = fa?.cursor ?? this.last!.a;
        const b = fb?.cursor ?? this.last!.b;
        out.push({ kind: 'twoHandEnd', a: { ...a }, b: { ...b }, hands: this.active });
        this.active = null;
        this.last = null;
        return;
      }
      this.last = { a: { ...fa.cursor }, b: { ...fb.cursor } };
      out.push({ kind: 'twoHandUpdate', a: { ...fa.cursor }, b: { ...fb.cursor }, hands: this.active });
      return;
    }
    if (!s.enabled.twoHand || r.locked) return;
    const pinching = [...r.hands.values()].filter(
      (h) => h.pinching && h.press && h.source !== 'mouse' && byId.has(h.id) && now - h.lastSeen < 200,
    );
    if (pinching.length < 2) return;
    pinching.sort((x, y) => x.press!.t - y.press!.t);
    const [x, y] = pinching.slice(-2);
    if (Math.abs(x.press!.t - y.press!.t) > s.twoHandWindowMs) return;
    const fa = byId.get(x.id)!;
    const fb = byId.get(y.id)!;
    this.active = [x.id, y.id];
    this.last = { a: { ...fa.cursor }, b: { ...fb.cursor } };
    r.consume(x.id);
    r.consume(y.id);
    out.push({ kind: 'twoHandStart', a: { ...fa.cursor }, b: { ...fb.cursor }, hands: this.active });
  }

  reset(): void {
    this.active = null;
    this.last = null;
  }
}
