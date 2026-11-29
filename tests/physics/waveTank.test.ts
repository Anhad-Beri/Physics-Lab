import { describe, it, expect, afterEach } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { getDef } from '../../src/equipment/registry';
import { measureWavelength, WaveGrid } from '../../src/physics/waveGrid';
import { addBarrier, setWaveCellPx, tankGrid, type TankData } from '../../src/equipment/waveTank';
import { perfCaps } from '../../src/core/perfMonitor';
import { testRc } from '../fixtures/rc';

afterEach(() => setWaveCellPx(5));

describe('wave tank (spec 01 §5.6)', () => {
  it('Courant number stays ≤ 0.5 via sub-steps', () => {
    expect(WaveGrid.substeps(1.5, 1 / 60, 0.05)).toBe(1);
    expect(WaveGrid.substeps(3, 1 / 60, 0.05)).toBe(2);
    expect(WaveGrid.substeps(3, 1 / 60, 0.04)).toBe(3);
  });

  it('measured λ = c/f within 5% (single source)', () => {
    for (const [c, f] of [
      [1.5, 1],
      [2, 2],
    ]) {
      const lab = new Lab();
      const t = lab.add('waveTank', { x: 800, y: 450 }, { c, f, template: 'single' });
      const d = t.data as TankData;
      // 5 s: the wave has crossed most of the tank.
      lab.steps(300);
      const g = tankGrid(t);
      const cell = d.w / g.nx;
      const j = Math.round(d.sources[0].y / cell);
      const i0 = Math.round(d.sources[0].x / cell) + 6;
      const lam = measureWavelength(g, j, i0, g.nx - 14);
      expect(lam).not.toBeNull();
      const lamM = (lam! * cell) / 100;
      expect(Math.abs(lamM - c / f) / (c / f)).toBeLessThan(0.05);
    }
  });

  it('sponge boundary absorbs: far less energy remains than with reflecting edges', () => {
    const run = (sponge: number) => {
      const g = new WaveGrid(120, 120, 0.05, sponge);
      for (let j = 0; j < 120; j++)
        for (let i = 0; i < 120; i++) {
          // Mexican hat (zero mean, so no lingering 2D tail).
          const r2 = ((i - 60) ** 2 + (j - 60) ** 2) / 18;
          const v = (1 - r2) * Math.exp(-r2);
          g.u[g.idx(i, j)] = v;
          g.prev[g.idx(i, j)] = v;
        }
      for (let k = 0; k < 360; k++) g.step(1 / 60, 1.5, []);
      return g.u.reduce((s, v) => s + v * v, 0);
    };
    expect(run(12)).toBeLessThan(run(0) * 0.1);
  });

  it('barriers block: the far side of a solid wall stays calm', () => {
    const lab = new Lab();
    const t = lab.add('waveTank', { x: 800, y: 450 }, { template: 'single' });
    const d = t.data as TankData;
    addBarrier(t, [
      { x: d.origin.x + d.w / 2, y: d.origin.y },
      { x: d.origin.x + d.w / 2, y: d.origin.y + d.h },
    ]);
    lab.steps(400);
    const g = tankGrid(t);
    let far = 0;
    let near = 0;
    for (let j = 15; j < g.ny - 15; j++) {
      for (let i = g.nx / 2 + 4; i < g.nx - 15; i++) far = Math.max(far, Math.abs(g.u[g.idx(i, j)]));
      for (let i = 15; i < g.nx / 2 - 4; i++) near = Math.max(near, Math.abs(g.u[g.idx(i, j)]));
    }
    expect(near).toBeGreaterThan(0.1);
    expect(far).toBeLessThan(1e-6);
  });

  it('double slit: waves get through the slits only', () => {
    const lab = new Lab();
    const t = lab.add('waveTank', { x: 800, y: 450 }, { template: 'double', f: 1.5 });
    lab.steps(360);
    const g = tankGrid(t);
    let beyond = 0;
    for (let j = 15; j < g.ny - 15; j++)
      for (let i = Math.round(g.nx * 0.45); i < g.nx - 15; i++)
        beyond = Math.max(beyond, Math.abs(g.u[g.idx(i, j)]));
    expect(beyond).toBeGreaterThan(0.05);
    expect(getDef('waveTank')!.readout!(t, testRc())[1]).toMatch(/λ = c \/ f = 1\.00 m/);
  });

  it('performance mode reduces the grid', () => {
    const lab = new Lab();
    const t = lab.add('waveTank', { x: 800, y: 450 }, {});
    const full = tankGrid(t).nx * tankGrid(t).ny;
    setWaveCellPx(perfCaps(true).waveCellPx);
    const reduced = tankGrid(t).nx * tankGrid(t).ny;
    expect(reduced).toBeLessThan(full / 2);
    lab.steps(5);
  });

  it('template switch, props and round-trip', () => {
    const lab = new Lab();
    const t = lab.add('waveTank', { x: 800, y: 450 }, {});
    const def = getDef('waveTank')!;
    def.setProp(t, 'template', 'two', lab);
    expect((t.data as TankData).sources.length).toBe(2);
    def.setProp(t, 'f', 2, lab);
    addBarrier(t, [
      { x: 500, y: 300 },
      { x: 600, y: 350 },
    ]);
    const json = JSON.parse(JSON.stringify(lab.serializeThings()));
    const lab2 = new Lab();
    lab2.loadThings(json);
    expect(JSON.parse(JSON.stringify(lab2.serializeThings()))).toEqual(json);
  });
});
