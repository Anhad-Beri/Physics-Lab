import { describe, it, expect } from 'vitest';
import { GestureRecognizer } from '../../src/input/gestureRecognizer';
import { cloneGestures } from '../../src/input/gestureSettings';
import { FakeHandSource } from '../../src/input/sources/FakeHandSource';
import { LockStage } from '../../src/input/stages/lock';
import type { GestureEvent, HandFrame } from '../../src/input/types';
import { gap, holdPose, pinchDrag, seq, swipe, type FakeHandSpec } from '../fixtures/hands';

function rig() {
  const settings = cloneGestures();
  const r = new GestureRecognizer(settings);
  const lock = new LockStage();
  const changes: boolean[] = [];
  lock.onChange = (l) => changes.push(l);
  r.stages.unshift(lock);
  const src = new FakeHandSource(settings);
  let t = 0;
  /** Play frames (30 fps) through the recognizer at 60 fps; extra frames (mouse) can be merged in. */
  const play = (frames: FakeHandSpec[][], extra?: (t: number) => HandFrame[]) => {
    src.play(frames, 30);
    const out: (GestureEvent & { t: number })[] = [];
    const end = t + (frames.length * 1000) / 30 + 50;
    for (; t < end; t += 1000 / 60) {
      const fs = [...src.poll(t), ...(extra?.(t) ?? [])];
      for (const e of r.update(fs, t)) out.push({ ...e, t });
    }
    return out;
  };
  return { r, lock, changes, play, settings };
}

const palm = (ms: number, o: Partial<FakeHandSpec> = {}) =>
  holdPose('palm', { x: 800, y: 400 }, ms, { facing: 'camera', ...o });

describe('gesture lock (spec 02 §4.1)', () => {
  it('palm to camera, still, 1000 ms → locks; again → unlocks after the cooldown', () => {
    const { r, changes, play } = rig();
    const ev = play(palm(1150));
    expect(ev.filter((e) => e.kind === 'lockToggled').length).toBe(1);
    expect(r.locked).toBe(true);
    // A short palm (< 1 s) doesn't unlock.
    play(seq(gap(300), palm(700)));
    expect(r.locked).toBe(true);
    play(seq(gap(1300), palm(1150)));
    expect(r.locked).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it('900 ms is not enough; the back of the hand does nothing', () => {
    const { r, play } = rig();
    play(palm(900));
    expect(r.locked).toBe(false);
    play(seq(gap(200), palm(1400, { facing: 'away' })));
    expect(r.locked).toBe(false);
  });

  it('moving the palm (> 40 px) restarts the hold', () => {
    const { r, play } = rig();
    play(
      seq(
        palm(600).slice(0, -1),
        swipe('palm', { x: 800, y: 400 }, { x: 900, y: 400 }, 300, { facing: 'camera' }),
        palm(600).slice(1),
      ),
    );
    expect(r.locked).toBe(false);
  });

  it('holding the palm keeps it locked (needs a pose break to toggle again)', () => {
    const { r, changes, play } = rig();
    play(palm(3500));
    expect(r.locked).toBe(true);
    expect(changes).toEqual([true]);
  });

  it('blocks all other hand events while locked, ends a running pinch, lets lock toggles through', () => {
    const { r, play } = rig();
    play(palm(1150));
    expect(r.locked).toBe(true);
    const ev = play(
      seq(
        gap(200),
        pinchDrag({ x: 300, y: 300 }, { x: 500, y: 300 }, 400),
        holdPose('fist', { x: 300, y: 300 }, 700),
      ),
    );
    expect(ev.filter((e) => e.kind !== 'lost')).toEqual([]);
  });

  it('mouse still works while hands are locked', () => {
    const { r, play } = rig();
    play(palm(1150));
    expect(r.locked).toBe(true);
    const mouse = (t: number): HandFrame[] => [
      {
        id: 'mouse',
        source: 'mouse',
        cursor: { x: 100, y: 100 },
        pinchRatio: t % 400 < 100 ? 0 : 1,
        confidence: 1,
      },
    ];
    const ev = play(gap(600), mouse);
    expect(ev.some((e) => e.kind === 'tap' && e.hand === 'mouse')).toBe(true);
  });

  it('can be disabled in settings', () => {
    const { r, play, settings } = rig();
    settings.enabled.lock = false;
    play(palm(1500));
    expect(r.locked).toBe(false);
  });

  it('hold multiplier scales the hold time', () => {
    const { r, play, settings } = rig();
    settings.holdMultiplier = 1.5;
    play(palm(1150));
    expect(r.locked).toBe(false);
    play(seq(gap(200), palm(1650)));
    expect(r.locked).toBe(true);
  });

  it('keyboard toggle (L) works regardless of cooldown', () => {
    const { r, lock } = rig();
    expect(lock.toggle(r)).toBe(true);
    expect(lock.toggle(r)).toBe(false);
  });
});
