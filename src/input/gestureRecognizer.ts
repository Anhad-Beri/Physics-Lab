import type { Vec } from '../core/types';
import { dist } from '../core/math';
import type { GestureEvent, HandFrame, HandSourceKind } from './types';
import { DEFAULT_GESTURES, type GestureSettings } from './gestureSettings';

export interface PressState {
  t: number;
  at: Vec;
  /** Max distance from the press point so far. */
  moved: number;
  /** A tool captured this press (no hold/menu). */
  consumed: boolean;
  holdFired: boolean;
}

export interface HandState {
  id: string;
  source: HandSourceKind;
  cursor: Vec;
  client?: Vec;
  lastSeen: number;
  pinching: boolean;
  press: PressState | null;
  frame: HandFrame;
}

/** Extra per-frame recognizers (pose holds, lock, two-hand…) plug in here. */
export interface RecognizerStage {
  name: string;
  /** Return true to swallow all other events for this frame (e.g. gesture lock). */
  update(r: GestureRecognizer, frames: HandFrame[], now: number, out: GestureEvent[]): boolean | void;
}

const isPointer = (s: HandSourceKind) => s === 'mouse' || s === 'touch';

/**
 * Per-hand state machines → semantic gesture events (spec 02 §4). This class implements the pinch flow
 * (press/move/release/tap/hold) and hand loss; pose holds, lock and two-hand are stages.
 */
export class GestureRecognizer {
  settings: GestureSettings;
  hands = new Map<string, HandState>();
  stages: RecognizerStage[] = [];
  /** While true, only lock toggles get through (set by the lock stage). */
  locked = false;

  constructor(settings: GestureSettings = DEFAULT_GESTURES) {
    this.settings = settings;
  }

  /** A tool captured this hand's press: no hold will fire. */
  consume(hand: string): void {
    const h = this.hands.get(hand);
    if (h?.press) h.press.consumed = true;
  }

  isPinching(frame: HandFrame, was: boolean): boolean {
    if (isPointer(frame.source)) return frame.pinchRatio < 0.5;
    const on = this.settings.pinchOn;
    return was ? frame.pinchRatio < on + this.settings.pinchHysteresis : frame.pinchRatio < on;
  }

  update(frames: HandFrame[], now: number): GestureEvent[] {
    const out: GestureEvent[] = [];
    const seen = new Set<string>();
    for (const f of frames) {
      seen.add(f.id);
      let h = this.hands.get(f.id);
      if (!h) {
        h = {
          id: f.id,
          source: f.source,
          cursor: f.cursor,
          client: f.client,
          lastSeen: now,
          pinching: false,
          press: null,
          frame: f,
        };
        this.hands.set(f.id, h);
      }
      h.cursor = f.cursor;
      h.client = f.client;
      h.lastSeen = now;
      h.frame = f;
    }
    // Hand loss: pointer sources disappear immediately; camera hands get a grace period.
    for (const [id, h] of this.hands) {
      if (seen.has(id)) continue;
      const grace = isPointer(h.source) ? 0 : this.settings.graceMs;
      if (now - h.lastSeen >= grace) {
        if (h.pinching) out.push({ kind: 'release', hand: id, at: h.cursor, source: h.source, lost: true });
        out.push({ kind: 'lost', hand: id });
        this.hands.delete(id);
      }
    }
    // Stages (lock first: it can swallow everything).
    const stageEvents: GestureEvent[] = [];
    let swallow = false;
    for (const s of this.stages) {
      if (s.update(this, frames, now, stageEvents)) swallow = true;
    }
    if (swallow || this.locked) {
      // Hands are blocked: end their pinches cleanly; only lock toggles get through. Mouse and touch
      // keep working (the lock is for hands talking freely in front of the camera).
      for (const h of this.hands.values()) {
        if (h.pinching && !isPointer(h.source)) {
          h.pinching = false;
          h.press = null;
          out.push({ kind: 'release', hand: h.id, at: h.cursor, source: h.source });
        }
      }
      for (const f of frames) if (isPointer(f.source)) this.pinchFlow(this.hands.get(f.id)!, f, now, out);
      return [...out, ...stageEvents.filter((e) => e.kind === 'lockToggled')];
    }
    for (const f of frames) this.pinchFlow(this.hands.get(f.id)!, f, now, out);
    out.push(...stageEvents);
    return out;
  }

  private pinchFlow(h: HandState, f: HandFrame, now: number, out: GestureEvent[]): void {
    const s = this.settings;
    const pinch = this.isPinching(f, h.pinching);
    if (pinch && !h.pinching) {
      h.pinching = true;
      h.press = { t: now, at: { ...f.cursor }, moved: 0, consumed: false, holdFired: false };
      out.push({ kind: 'press', hand: h.id, at: f.cursor, source: h.source, client: f.client });
      if (f.secondary) {
        h.press.holdFired = true;
        out.push({ kind: 'hold', hand: h.id, at: f.cursor, source: h.source });
      }
      return;
    }
    if (!pinch && h.pinching) {
      h.pinching = false;
      const p = h.press;
      h.press = null;
      out.push({ kind: 'release', hand: h.id, at: f.cursor, source: h.source });
      if (p && !p.holdFired && now - p.t < s.tapMs && p.moved < s.tapMovePx) {
        out.push({ kind: 'tap', hand: h.id, at: p.at, source: h.source, client: f.client });
      }
      return;
    }
    if (h.pinching && h.press) {
      const p = h.press;
      p.moved = Math.max(p.moved, dist(p.at, f.cursor));
      out.push({ kind: 'move', hand: h.id, at: f.cursor, source: h.source });
      if (!p.consumed && !p.holdFired && now - p.t >= s.holdMs && p.moved < s.holdMovePx) {
        p.holdFired = true;
        out.push({ kind: 'hold', hand: h.id, at: p.at, source: h.source });
      }
    }
  }

  /** Hold progress 0–1 for a hand's current press (for the cursor ring). */
  holdProgress(hand: string, now: number): number {
    const h = this.hands.get(hand);
    const p = h?.press;
    if (!p || p.consumed || p.holdFired || p.moved >= this.settings.holdMovePx) return 0;
    return Math.min(1, (now - p.t) / this.settings.holdMs);
  }

  reset(): void {
    this.hands.clear();
  }
}
