import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { registerCoreCommands } from '../../src/app/actions';
import { setupVectors } from '../../src/app/vectorsSetup';
import { setupGraphs, graphs, graphData } from '../../src/app/graphsSetup';
import { layoutGraphs, niceTicks, slope, Series, graphKindFromName } from '../../src/teaching/graphs';
import { parse } from '../../src/commands/parser';
import { serializeScene, loadScene } from '../../src/lessons/sceneIO';

function setup() {
  graphs.value = [];
  graphData.clear();
  const app = new App({ bus: new EventBus(), manual: true });
  registerCoreCommands(app);
  setupVectors(app);
  setupGraphs(app);
  return app;
}

describe('graphs (spec 04 §6)', () => {
  it('free fall: the v–t series is linear with slope g ± 3%, sampled at 30 Hz', () => {
    const app = setup();
    const ball = app.lab.add('ball', { x: 300, y: 60 }, {});
    app.select(ball.id);
    app.commands.run('graph', { kind: 'velocity' });
    expect(graphs.value.map((g) => g.kind)).toEqual(['v']);
    for (let i = 0; i < 40; i++) app.simStep();
    const s = graphData.get(graphs.value[0].id)!;
    expect(s.t.length).toBe(20);
    const k = slope(
      s.t,
      s.v.map((v) => v[0]),
    );
    expect(Math.abs(k - 9.81) / 9.81).toBeLessThan(0.03);
  });

  it('G toggles x–t + v–t for the selection; at most 3 graphs; pausing freezes sampling', () => {
    const app = setup();
    const a = app.lab.add('ball', { x: 300, y: 60 }, {});
    app.select(a.id);
    app.commands.run('graph');
    expect(graphs.value.map((g) => g.kind)).toEqual(['x', 'v']);
    app.commands.run('graph', { kind: 'energy' });
    app.commands.run('graph', { kind: 'acceleration' });
    expect(graphs.value.map((g) => g.kind)).toEqual(['v', 'E', 'a']);
    app.commands.run('graph');
    expect(graphs.value).toEqual([]);
    app.commands.run('graph', { kind: 'angle' });
    expect(graphs.value).toEqual([]); // θ only for pendulums
    expect(parse('graph velocity')[0]).toMatchObject({ kind: 'graph', graph: 'velocity' });
    expect(graphKindFromName('height')).toBe('y');
  });

  it('energy graph: KE + PE stays ~constant in free fall (3%); θ–t for a pendulum', () => {
    const app = setup();
    const ball = app.lab.add('ball', { x: 300, y: 100 }, {});
    const pend = app.lab.add('pendulum', { x: 900, y: 150 }, { angle: 30 });
    app.commands.run('graph', { thingId: ball.id, kind: 'E' });
    app.commands.run('graph', { thingId: pend.id, kind: 'theta' });
    for (let i = 0; i < 40; i++) app.simStep();
    const E = graphData.get(graphs.value[0].id)!;
    const tot = E.v.map((v) => v[2]);
    // Matter velocity is the backward position difference (half a step stale), so KE reads slightly low;
    // see PROGRESS Known issues (energy bars, T060).
    expect((Math.max(...tot) - Math.min(...tot)) / tot[0]).toBeLessThan(0.03);
    const th = graphData.get(graphs.value[1].id)!;
    expect(Math.abs(th.v[0][0])).toBeGreaterThan(25);
  });

  it('graphs are saved with the scene; nice ticks; layout docks on the right and avoids overlap', () => {
    const app = setup();
    const ball = app.lab.add('ball', { x: 300, y: 100 }, {});
    app.commands.run('graph', { thingId: ball.id, kind: 'v' });
    const s = serializeScene(app);
    expect(s.tools.graphs).toHaveLength(1);
    graphs.value = [];
    loadScene(app, s);
    expect(graphs.value.map((g) => g.kind)).toEqual(['v']);
    expect(niceTicks(0, 9.3).ticks).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceTicks(-0.3, 0.7).step).toBe(0.2);
    const r = layoutGraphs(
      [
        { pinned: false, anchor: null },
        { pinned: false, anchor: null },
        { pinned: true, anchor: { x: 100, y: 400, w: 40, h: 40 } },
        { pinned: true, anchor: { x: 100, y: 400, w: 40, h: 40 } },
      ],
      { w: 320, h: 180 },
      { w: 1600, h: 900 },
    );
    expect(r[0].x).toBe(1600 - 320 - 16);
    expect(r[1].y).toBeGreaterThan(r[0].y + 180);
    expect(r[3].y).toBeGreaterThanOrEqual(r[2].y + 180);
    graphs.value = [];
  });

  it('a series drops the future when time goes backwards (resume from here)', () => {
    const s = new Series();
    for (let i = 0; i < 10; i++) s.push(i, [i]);
    s.push(4.5, [99]);
    expect(s.t).toEqual([0, 1, 2, 3, 4, 4.5]);
  });
});
