import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { Lab } from '../../src/sim/lab';
import { EventBus } from '../../src/core/events';
import { GROUND_Y } from '../../src/core/units';
import { mainBody } from '../../src/equipment/base';
import { PRESETS, presetScene } from '../../src/lessons/presets';
import { applySceneToLab } from '../../src/lessons/sceneIO';
import { parseScene } from '../../src/lessons/schema';

function loaded(id: string): Lab {
  const lab = new Lab({ bus: new EventBus() });
  applySceneToLab(lab, presetScene(id));
  return lab;
}

const finiteLab = (lab: Lab) =>
  lab.things.every((t) =>
    t.bodies.every((b) =>
      [b.position.x, b.position.y, b.velocity.x, b.velocity.y, b.angle].every(Number.isFinite),
    ),
  );

describe('experiment presets (T022)', () => {
  it('there are 10 presets', () => expect(PRESETS.length).toBe(10));

  for (const p of PRESETS) {
    it(`${p.id}: valid SceneJSON, loads, releases and runs 3 s without NaN`, () => {
      const scene = presetScene(p.id);
      expect(() => parseScene(JSON.parse(JSON.stringify(scene)))).not.toThrow();
      expect(scene.caption?.text.length).toBeGreaterThan(10);
      const lab = loaded(p.id);
      expect(lab.things.length).toBe(scene.things.length);
      lab.release();
      lab.steps(180);
      expect(finiteLab(lab)).toBe(true);
      // Nothing escaped the stage.
      for (const t of lab.things) {
        const pos = lab.position(t);
        expect(pos.y).toBeLessThanOrEqual(GROUND_Y + 5);
      }
    });
  }

  it('the scene round-trips: load → serialize equals the preset things', () => {
    for (const p of PRESETS) {
      const scene = presetScene(p.id);
      const lab = new Lab({ bus: new EventBus() });
      applySceneToLab(lab, scene);
      expect(lab.serializeThings()).toEqual(scene.things);
    }
  });

  it('free fall: 1 kg and 10 kg land together at t = √(2h/g)', () => {
    const lab = loaded('freefall');
    const [a, b] = lab.things.map((t) => mainBody(t)!);
    const h1 = (GROUND_Y - a.bounds.max.y) / 100;
    const h2 = (GROUND_Y - b.bounds.max.y) / 100;
    lab.release();
    const land: number[] = [-1, -1];
    for (let i = 1; i <= 600 && (land[0] < 0 || land[1] < 0); i++) {
      lab.step();
      if (land[0] < 0 && a.bounds.max.y >= GROUND_Y - 0.5) land[0] = i / 60;
      if (land[1] < 0 && b.bounds.max.y >= GROUND_Y - 0.5) land[1] = i / 60;
    }
    const g = 9.81;
    expect(land[0]).toBeGreaterThan(0);
    expect(Math.abs(land[0] - Math.sqrt((2 * h1) / g))).toBeLessThan(0.03 * Math.sqrt((2 * h1) / g) + 1 / 60);
    expect(Math.abs(land[1] - Math.sqrt((2 * h2) / g))).toBeLessThan(0.03 * Math.sqrt((2 * h2) / g) + 1 / 60);
    // Same height bottoms → same landing time (within one step), mass doesn't matter.
    if (Math.abs(h1 - h2) < 0.01) expect(Math.abs(land[0] - land[1])).toBeLessThanOrEqual(1 / 60 + 1e-9);
  });

  it('collision: momentum before = after (±2 %), elastic speeds match theory (±5 %)', () => {
    const lab = loaded('momentum');
    const [ta, tb] = lab.things;
    const a = mainBody(ta)!;
    const b = mainBody(tb)!;
    const ma = 1;
    const mb = 3;
    lab.release();
    lab.step();
    const va0 = (a.velocity.x * 60) / 100;
    const p0 = ma * va0 + mb * ((b.velocity.x * 60) / 100);
    expect(va0).toBeCloseTo(5.4, 1);
    // Run until A has bounced back and they separate.
    let sep = -1;
    for (let i = 0; i < 600; i++) {
      lab.step();
      if (a.velocity.x < 0 && b.velocity.x > 0 && b.position.x - a.position.x > 120) {
        sep = i;
        break;
      }
    }
    expect(sep).toBeGreaterThan(0);
    lab.steps(5);
    const va = (a.velocity.x * 60) / 100;
    const vb = (b.velocity.x * 60) / 100;
    const p1 = ma * va + mb * vb;
    expect(Math.abs(p1 - p0)).toBeLessThan(0.02 * Math.abs(p0));
    // Elastic: va' = (ma−mb)/(ma+mb)·va0 = −2.7, vb' = 2ma/(ma+mb)·va0 = 2.7
    expect(Math.abs(va - -2.7)).toBeLessThan(0.05 * 2.7);
    expect(Math.abs(vb - 2.7)).toBeLessThan(0.05 * 2.7);
  });
});
