import { describe, it, expect } from 'vitest';
import { GestureRecognizer } from '../../src/input/gestureRecognizer';
import { cloneGestures } from '../../src/input/gestureSettings';
import { PoseStage } from '../../src/input/stages/poses';
import type { GestureEvent, HandFrame, Pose } from '../../src/input/types';

const DT = 1000 / 30;

function rig(patch: (s: ReturnType<typeof cloneGestures>) => void = () => {}) {
  const s = cloneGestures();
  patch(s);
  const r = new GestureRecognizer(s);
  const stage = new PoseStage();
  r.stages.push(stage);
  let now = 0;
  const events: { t: number; e: GestureEvent }[] = [];
  const frame = (pose: Pose, at = { x: 800, y: 450 }, extra: Partial<HandFrame> = {}): HandFrame => ({
    id: 'cam0',
    source: 'camera',
    cursor: at,
    pinchRatio: 1,
    pose,
    confidence: 1,
    ...extra,
  });
  /** Feed `ms` of frames; `poseAt(i)` gives the pose of frame i. */
  const feed = (
    ms: number,
    poseAt: (i: number) => Pose,
    opts: { move?: (i: number) => { x: number; y: number }; extra?: Partial<HandFrame> } = {},
  ) => {
    const n = Math.round(ms / DT);
    for (let i = 0; i < n; i++) {
      now += DT;
      for (const e of r.update([frame(poseAt(i), opts.move?.(i), opts.extra)], now))
        events.push({ t: now, e });
    }
  };
  const holds = () =>
    events
      .filter((x) => x.e.kind === 'poseHold')
      .map((x) => ({ t: x.t, pose: (x.e as { pose: Pose }).pose }));
  return { r, s, stage, feed, holds, now: () => now };
}

describe('pose-hold state machine (spec 02 §4.4)', () => {
  it('fist held 400 ms fires once; holding on does not repeat; release + hold again fires again', () => {
    const { feed, holds } = rig();
    feed(350, () => 'fist');
    expect(holds()).toEqual([]);
    feed(100, () => 'fist');
    expect(holds().map((h) => h.pose)).toEqual(['fist']);
    expect(holds()[0].t).toBeGreaterThanOrEqual(400);
    expect(holds()[0].t).toBeLessThan(480);
    feed(2000, () => 'fist');
    expect(holds()).toHaveLength(1);
    feed(400, () => 'none');
    feed(500, () => 'fist');
    expect(holds().map((h) => h.pose)).toEqual(['fist', 'fist']);
  });

  it('stability window: needs ≥ 80 % of frames', () => {
    const a = rig();
    a.feed(1500, (i) => (i % 4 === 3 ? 'none' : 'fist')); // 75 %
    expect(a.holds()).toEqual([]);
    const b = rig();
    b.feed(1500, (i) => (i % 6 === 5 ? 'none' : 'fist')); // 83 %
    expect(b.holds().map((h) => h.pose)).toEqual(['fist']);
  });

  it('moving ≥ 60 px during the window cancels the hold', () => {
    const { feed, holds } = rig();
    feed(1200, () => 'thumbsUp', { move: (i) => ({ x: 800 + (i % 2) * 70, y: 450 }) });
    expect(holds()).toEqual([]);
  });

  it('hold time × settings multiplier; point needs 600 ms', () => {
    const a = rig((s) => (s.holdMultiplier = 2));
    a.feed(750, () => 'peace');
    expect(a.holds()).toEqual([]);
    a.feed(150, () => 'peace');
    expect(a.holds().map((h) => h.pose)).toEqual(['peace']);
    const b = rig();
    b.feed(500, () => 'point');
    expect(b.holds()).toEqual([]);
    b.feed(200, () => 'point');
    expect(b.holds().map((h) => h.pose)).toEqual(['point']);
  });

  it('per-hand cooldown after any pose (600 ms)', () => {
    const { feed, holds } = rig();
    feed(450, () => 'fist');
    const t0 = holds()[0].t;
    feed(1200, () => 'callMe');
    const call = holds().find((h) => h.pose === 'callMe')!;
    expect(call.t - t0).toBeGreaterThanOrEqual(600);
  });

  it('disabled poses, pinching, gesture lock and mouse frames never fire', () => {
    const a = rig((s) => (s.enabled.fist = false));
    a.feed(1500, () => 'fist');
    expect(a.holds()).toEqual([]);
    const b = rig();
    b.feed(1500, () => 'fist', { extra: { pinchRatio: 0.05 } });
    expect(b.holds()).toEqual([]);
    const c = rig();
    c.r.locked = true;
    c.feed(1500, () => 'fist');
    expect(c.holds()).toEqual([]);
    const d = rig();
    d.feed(1500, () => 'fist', { extra: { source: 'mouse', id: 'mouse' } });
    expect(d.holds()).toEqual([]);
  });

  it('priority order and progress ring', () => {
    const { r, stage, feed, holds, now } = rig();
    feed(200, () => 'thumbsUp');
    const p = stage.progress('cam0', now(), r)!;
    expect(p.pose).toBe('thumbsUp');
    expect(p.icon).toBe('👍');
    expect(p.p).toBeGreaterThan(0.35);
    expect(p.p).toBeLessThan(0.65);
    feed(250, () => 'thumbsUp');
    expect(holds().map((h) => h.pose)).toEqual(['thumbsUp']);
    // During the cooldown there is no ring.
    expect(stage.progress('cam0', now(), r)).toBeNull();
  });
});
