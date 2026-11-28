import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { GrabTool } from '../../src/input/tools/GrabTool';
import { InteractionController } from '../../src/input/interaction';
import { mainBody } from '../../src/equipment/base';

function setup(paused = false) {
  const lab = new Lab({ g: 0 });
  let sel: string | null = null;
  const grab = new GrabTool({ lab, isPaused: () => paused, select: (id) => (sel = id) });
  const ic = new InteractionController();
  ic.addTool(grab);
  return { lab, grab, ic, sel: () => sel };
}
const P = (x: number, y: number) => ({ x, y });

describe('GrabTool', () => {
  it('drags and throws a dynamic body', () => {
    const { lab, ic } = setup();
    const t = lab.add('ball', P(400, 400));
    ic.handle([{ kind: 'press', hand: 'm', at: P(400, 400), source: 'mouse' }]);
    for (let i = 1; i <= 20; i++) {
      ic.handle([{ kind: 'move', hand: 'm', at: P(400 + i * 15, 400), source: 'mouse' }]);
      lab.step();
    }
    ic.handle([{ kind: 'release', hand: 'm', at: P(700, 400), source: 'mouse' }]);
    const b = mainBody(t)!;
    expect(b.velocity.x * 0.6).toBeGreaterThan(2);
    expect(lab.world.engine.world.constraints.length).toBe(0);
  });

  it('hover things come alive when grabbed; frozen statics move by position', () => {
    const { lab, ic } = setup();
    const h = lab.add('box', P(300, 300), { hover: true });
    ic.handle([{ kind: 'press', hand: 'a', at: P(300, 300), source: 'mouse' }]);
    expect(h.hover).toBe(false);
    expect(mainBody(h)!.isStatic).toBe(false);
    ic.handle([{ kind: 'release', hand: 'a', at: P(300, 300), source: 'mouse' }]);
    const f = lab.add('box', P(800, 300), { frozen: true });
    ic.handle([{ kind: 'press', hand: 'a', at: P(800, 300), source: 'mouse' }]);
    ic.handle([{ kind: 'move', hand: 'a', at: P(900, 350), source: 'mouse' }]);
    ic.handle([{ kind: 'release', hand: 'a', at: P(900, 350), source: 'mouse' }]);
    expect(mainBody(f)!.position.x).toBeCloseTo(900);
    expect(mainBody(f)!.isStatic).toBe(true);
  });

  it('moves pendulum anchors', () => {
    const { lab, ic } = setup();
    const p = lab.add('pendulum', P(800, 100));
    const a = { ...(p.data.anchor as { x: number; y: number }) };
    ic.handle([{ kind: 'press', hand: 'a', at: { ...a }, source: 'mouse' }]);
    ic.handle([{ kind: 'move', hand: 'a', at: P(a.x + 100, a.y), source: 'mouse' }]);
    expect((p.data.anchor as { x: number }).x).toBeCloseTo(a.x + 100);
    expect(p.constraints[0].pointA.x).toBeCloseTo(a.x + 100);
  });

  it('paused: dynamic body moves directly', () => {
    const { lab, ic } = setup(true);
    const t = lab.add('ball', P(400, 400));
    ic.handle([{ kind: 'press', hand: 'a', at: P(400, 400), source: 'mouse' }]);
    ic.handle([{ kind: 'move', hand: 'a', at: P(500, 420), source: 'mouse' }]);
    expect(mainBody(t)!.position.x).toBeCloseTo(500);
  });

  it('tap selects, tap on empty deselects; locked things are not grabbed', () => {
    const { lab, ic, sel } = setup();
    const t = lab.add('ball', P(400, 400));
    ic.handle([{ kind: 'tap', hand: 'a', at: P(400, 400), source: 'mouse' }]);
    expect(sel()).toBe(t.id);
    ic.handle([{ kind: 'tap', hand: 'a', at: P(1200, 200), source: 'mouse' }]);
    expect(sel()).toBeNull();
    t.locked = true;
    ic.handle([{ kind: 'press', hand: 'a', at: P(400, 400), source: 'mouse' }]);
    expect(ic.isCaptured('a')).toBe(false);
  });
});
