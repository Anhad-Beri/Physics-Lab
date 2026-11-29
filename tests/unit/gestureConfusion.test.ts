import { describe, it, expect } from 'vitest';
import { GestureRecognizer } from '../../src/input/gestureRecognizer';
import { cloneGestures } from '../../src/input/gestureSettings';
import { LockStage } from '../../src/input/stages/lock';
import { PoseStage } from '../../src/input/stages/poses';
import { TwoHandStage } from '../../src/input/stages/twoHand';
import { FakeHandSource } from '../../src/input/sources/FakeHandSource';
import type { FakeHandSpec } from '../../src/input/synthHand';
import type { GestureEvent } from '../../src/input/types';
import { holdPose, pinchDrag, swipe, twoHandStretch, seq, gap } from '../fixtures/hands';

const AT = { x: 800, y: 450 };

/** Runs a fixture through the real recognizer with every stage; counts gesture classes. */
function classify(frames: FakeHandSpec[][]): Record<string, number> {
  const s = cloneGestures();
  s.enabled.flick = true; // on here so the matrix proves it never fires by accident
  const r = new GestureRecognizer(s);
  r.stages.unshift(new LockStage());
  r.stages.push(new PoseStage(), new TwoHandStage());
  const fake = new FakeHandSource(s);
  let now = 0;
  fake.clock = () => now;
  fake.play(frames, 30);
  const counts: Record<string, number> = {};
  const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
  const strokes = new Set<string>();
  for (let i = 0; i < 2000 && (i < 5 || fake.playing); i++) {
    now += 1000 / 60;
    const evs: GestureEvent[] = r.update(fake.poll(now), now);
    for (const e of evs) {
      if (e.kind === 'lockToggled') bump('lock');
      else if (e.kind === 'poseHold') bump(`pose:${e.pose}`);
      else if (e.kind === 'poseSwipe') bump(`swipe:${e.pose}:${e.dir}`);
      else if (e.kind === 'palmSwipe' && e.done) bump('palmSwipe');
      else if (e.kind === 'flick' && !strokes.has(`${e.hand}:${e.stroke}`)) {
        strokes.add(`${e.hand}:${e.stroke}`);
        bump('flick');
      } else if (e.kind === 'twoHandStart') bump('twoHand');
      else if (e.kind === 'press' || e.kind === 'tap' || e.kind === 'hold') bump(e.kind);
    }
  }
  return counts;
}

const lead = gap(100);
const CASES: [string, FakeHandSpec[][], Record<string, number>][] = [
  ['lock (palm to camera)', holdPose('palm', AT, 1300, { facing: 'camera' }), { lock: 1 }],
  ['fist', holdPose('fist', AT, 700), { 'pose:fist': 1 }],
  ['thumbs-up', holdPose('thumbsUp', AT, 700), { 'pose:thumbsUp': 1 }],
  ['peace', holdPose('peace', AT, 700), { 'pose:peace': 1 }],
  ['call-me', holdPose('callMe', AT, 700), { 'pose:callMe': 1 }],
  ['point', holdPose('point', AT, 900), { 'pose:point': 1 }],
  [
    'peace swipe left',
    swipe('peace', { x: 1100, y: 450 }, { x: 700, y: 460 }, 300),
    { 'swipe:peace:left': 1 },
  ],
  [
    'palm swipe (away)',
    swipe('palm', { x: 400, y: 450 }, { x: 1000, y: 450 }, 400, { facing: 'away' }),
    { palmSwipe: 1 },
  ],
  ['flick', swipe('point', { x: 500, y: 450 }, { x: 900, y: 450 }, 200), { flick: 1 }],
  ['pinch tap', pinchDrag(AT, AT, 100), { press: 1, tap: 1 }],
  ['pinch hold', pinchDrag(AT, AT, 1000), { press: 1, hold: 1 }],
  ['pinch drag', pinchDrag(AT, { x: 1100, y: 450 }, 600), { press: 1 }],
  ['two-hand stretch', twoHandStretch(AT, 200, 350, 0, 15, 600), { press: 2, twoHand: 1 }],
];

describe('gesture cross-confusion matrix (spec 02 §7)', () => {
  for (const [name, frames, expected] of CASES) {
    it(`${name} fires exactly its gesture`, () => {
      expect(classify(seq(lead, frames, gap(300)))).toEqual(expected);
    });
  }

  it('also holds for the left hand, rotated ±25° with 3 % noise', () => {
    for (const rotation of [-25, 25]) {
      const o = { handedness: 'Left' as const, rotation, noise: 0.03 };
      expect(classify(seq(lead, holdPose('fist', AT, 700, o), gap(300)))).toEqual({ 'pose:fist': 1 });
      expect(classify(seq(lead, holdPose('thumbsUp', AT, 700, o), gap(300)))).toEqual({
        'pose:thumbsUp': 1,
      });
      expect(classify(seq(lead, holdPose('peace', AT, 700, o), gap(300)))).toEqual({ 'pose:peace': 1 });
    }
  });

  it('gesture lock blocks every other gesture', () => {
    const all = seq(
      lead,
      holdPose('palm', AT, 1300, { facing: 'camera' }),
      gap(300),
      holdPose('fist', AT, 700),
      gap(300),
      swipe('palm', { x: 400, y: 450 }, { x: 1000, y: 450 }, 400, { facing: 'away' }),
      gap(300),
      pinchDrag(AT, AT, 100),
      gap(300),
      twoHandStretch(AT, 200, 350, 0, 15, 600),
      gap(300),
    );
    expect(classify(all)).toEqual({ lock: 1 });
  });
});
