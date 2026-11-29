import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { swipe, seq, gap } from '../fixtures/hands';
import { setupEraser } from '../../src/app/eraserSetup';
import { setupHistory } from '../../src/app/historySetup';
import { store } from '../../src/core/store';

const line = (y: number) => ({
  points: [
    { x: 600, y },
    { x: 700, y },
    { x: 800, y },
  ],
  color: '#fff',
  width: 6,
  kind: 'chalk' as const,
  persist: true,
});

function rig() {
  store.tool.value = 'grab';
  const r = handRig((a) => {
    setupHistory(a);
    setupEraser(a);
  });
  r.app.chalk.add(line(450), r.app.now);
  r.app.chalk.add(line(150), r.app.now);
  return r;
}

describe('palm swipe → eraser sweep (T082)', () => {
  it('a fast palm (facing away) across a stroke erases it, leaves strokes off the path', () => {
    const { app, play, events } = rig();
    play(
      seq(
        gap(100),
        swipe('palm', { x: 400, y: 450 }, { x: 1000, y: 450 }, 400, { facing: 'away' }),
        gap(200),
      ),
    );
    expect(events.some((e) => e.kind === 'palmSwipe' && !e.done)).toBe(true);
    expect(events.some((e) => e.kind === 'palmSwipe' && e.done)).toBe(true);
    expect(app.chalk.strokes.map((s) => s.points[0].y)).toEqual([150]);
    // One undo entry per sweep.
    app.commands.run('undo');
    expect(app.chalk.strokes).toHaveLength(2);
  });

  it('a slow palm, or a palm facing the camera, does not erase', () => {
    const a = rig();
    a.play(
      seq(
        gap(100),
        swipe('palm', { x: 400, y: 450 }, { x: 1000, y: 450 }, 3000, { facing: 'away' }),
        gap(200),
      ),
    );
    expect(a.app.chalk.strokes).toHaveLength(2);
    const b = rig();
    b.play(
      seq(
        gap(100),
        swipe('palm', { x: 400, y: 450 }, { x: 1000, y: 450 }, 400, { facing: 'camera' }),
        gap(200),
      ),
    );
    expect(b.app.chalk.strokes).toHaveLength(2);
  });

  it('with the eraser tool active any palm orientation erases; disabled flag never does', () => {
    const a = rig();
    store.tool.value = 'eraser';
    a.play(
      seq(
        gap(100),
        swipe('palm', { x: 400, y: 450 }, { x: 1000, y: 450 }, 400, { facing: 'camera' }),
        gap(200),
      ),
    );
    expect(a.app.chalk.strokes).toHaveLength(1);
    store.tool.value = 'grab';
    const b = rig();
    b.app.input!.settings.enabled.palmSwipe = false;
    b.play(
      seq(
        gap(100),
        swipe('palm', { x: 400, y: 450 }, { x: 1000, y: 450 }, 400, { facing: 'away' }),
        gap(200),
      ),
    );
    expect(b.app.chalk.strokes).toHaveLength(2);
  });
});
