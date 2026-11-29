import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { setupReplay } from '../../src/app/replaySetup';
import { setupTrails, allTrails } from '../../src/app/trailsSetup';
import { registerCoreCommands } from '../../src/app/actions';
import { trailOf, trailThings } from '../../src/teaching/trails';
import { serializeScene, loadScene } from '../../src/lessons/sceneIO';

function setup() {
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupReplay(app);
  setupTrails(app);
  return app;
}

describe('motion trails (spec 04 §3)', () => {
  it('a trail covers the last N s with alpha fading from old to new', () => {
    const app = setup();
    const ball = app.lab.add('ball', { x: 300, y: 100 }, {});
    for (let i = 0; i < 300; i++) app.simStep();
    const tr3 = trailOf(app.replay!, `${ball.id}#0`, 3);
    // Points closer than 2 px merge (the ball comes to rest), so fewer than 180 samples remain.
    expect(tr3.length).toBeGreaterThan(5);
    expect(tr3.length).toBeLessThanOrEqual(182);
    expect(tr3.at(-1)!.a).toBe(1);
    expect(tr3[0].a).toBeLessThan(0.02);
    // The setting length is respected.
    expect(trailOf(app.replay!, `${ball.id}#0`, 1).length).toBeLessThanOrEqual(62);
  });

  it('a body at rest collapses to a couple of points (perf, spec 10 §4)', () => {
    const app = setup();
    const box = app.lab.add('box', { x: 300, y: 820 }, {});
    for (let i = 0; i < 400; i++) app.simStep();
    const tr = trailOf(app.replay!, `${box.id}#0`, 3);
    expect(tr.length).toBeLessThanOrEqual(3);
    expect(tr.at(-1)!.a).toBe(1);
  });

  it('per-object flag or all; static things never get trails', () => {
    const app = setup();
    const a = app.lab.add('ball', { x: 300, y: 100 }, {});
    app.lab.add('ball', { x: 600, y: 100 }, {});
    app.lab.add('platform', { x: 800, y: 600 }, {});
    expect(trailThings(app.lab.things, false)).toEqual([]);
    app.select(a.id);
    app.commands.run('trail');
    expect(trailThings(app.lab.things, false).map((t) => t.id)).toEqual([a.id]);
    app.commands.run('trails');
    expect(allTrails.value).toBe(true);
    expect(trailThings(app.lab.things, true)).toHaveLength(2);
  });

  it('the all-trails toggle and per-object flags are saved with the scene', () => {
    const app = setup();
    const a = app.lab.add('ball', { x: 300, y: 100 }, {});
    a.data.trail = true;
    allTrails.value = true;
    const s = serializeScene(app);
    expect(s.tools.trails).toBe(true);
    allTrails.value = false;
    loadScene(app, s);
    expect(allTrails.value).toBe(true);
    expect(app.lab.things[0].data.trail).toBe(true);
    allTrails.value = false;
  });
});
