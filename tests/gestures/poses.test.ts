import { describe, it, expect } from 'vitest';
import { classifyPose, handCursor, handFeatures, palmFacing } from '../../src/input/handPose';
import type { Pose } from '../../src/input/types';
import { synthHand } from '../fixtures/hands';
import { FakeHandSource } from '../../src/input/sources/FakeHandSource';
import { cloneGestures } from '../../src/input/gestureSettings';

const POSES: Pose[] = ['pinch', 'point', 'palm', 'fist', 'thumbsUp', 'peace', 'callMe'];
const HANDS = ['Right', 'Left'] as const;
const ROTATIONS = [-25, -12, 0, 12, 25];

describe('pose classification (spec 02 §3)', () => {
  for (const pose of POSES) {
    it(`${pose}: both hands, ±25° rotation, 3% noise`, () => {
      const misses: string[] = [];
      for (const handedness of HANDS) {
        for (const rotation of ROTATIONS) {
          for (const seed of [1, 2, 3]) {
            for (const scale of [0.7, 1, 1.4]) {
              const lm = synthHand({
                pose,
                at: { x: 800, y: 450 },
                handedness,
                rotation,
                noise: 0.03,
                seed,
                scale,
              });
              const got = classifyPose(handFeatures(lm)).pose;
              if (got !== pose)
                misses.push(`${handedness} rot ${rotation} seed ${seed} scale ${scale} → ${got}`);
            }
          }
        }
      }
      expect(misses).toEqual([]);
    });
  }

  it('the cursor lands at the requested point', () => {
    for (const pose of POSES) {
      const lm = synthHand({ pose, at: { x: 321, y: 654 }, rotation: 10 });
      const c = handCursor(lm, handFeatures(lm).pinchRatio);
      expect(c.x).toBeCloseTo(321, 6);
      expect(c.y).toBeCloseTo(654, 6);
    }
  });

  it('palm facing: camera vs away, both hands', () => {
    for (const handedness of HANDS) {
      const toward = handFeatures(
        synthHand({ pose: 'palm', at: { x: 500, y: 500 }, handedness, facing: 'camera' }),
      );
      const away = handFeatures(
        synthHand({ pose: 'palm', at: { x: 500, y: 500 }, handedness, facing: 'away' }),
      );
      expect(palmFacing(toward, handedness)).toBe(true);
      expect(palmFacing(away, handedness)).toBe(false);
      // A calibrated sign of −1 flips it.
      expect(palmFacing(toward, handedness, -1)).toBe(false);
    }
  });

  it('pinch hysteresis: a ratio between on and off keeps the previous state', () => {
    const f = handFeatures(synthHand({ pose: 'pinch', at: { x: 0, y: 0 } }));
    const mid = { ...f, pinchRatio: 0.35 };
    expect(classifyPose(mid, { pinchOn: 0.28, pinchOff: 0.42, wasPinching: true }).pose).toBe('pinch');
    expect(classifyPose(mid, { pinchOn: 0.28, pinchOff: 0.42, wasPinching: false }).pose).not.toBe('pinch');
  });

  it('palm size is ≈ 120 px at scale 1', () => {
    expect(handFeatures(synthHand({ pose: 'palm', at: { x: 0, y: 0 } })).palm).toBeCloseTo(120, 0);
  });
});

describe('FakeHandSource', () => {
  it('plays frames at the given fps through the pose pipeline', () => {
    const src = new FakeHandSource(cloneGestures());
    src.play(
      [
        [{ pose: 'palm', at: { x: 100, y: 100 } }],
        [{ pose: 'pinch', at: { x: 110, y: 100 } }],
        [
          { pose: 'fist', at: { x: 120, y: 100 } },
          { pose: 'peace', at: { x: 900, y: 100 }, handedness: 'Left' },
        ],
      ],
      10,
    );
    expect(src.poll(0)[0].pose).toBe('palm');
    const f1 = src.poll(100)[0];
    expect(f1.pose).toBe('pinch');
    expect(f1.cursor.x).toBeCloseTo(110, 5);
    const f2 = src.poll(200);
    expect(f2.map((f) => f.pose)).toEqual(['fist', 'peace']);
    expect(f2[1].id).toBe('fake1');
    expect(src.poll(300)).toEqual([]);
  });
});
