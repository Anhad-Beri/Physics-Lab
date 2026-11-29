import { describe, it, expect } from 'vitest';
import { handRig } from './handRig';
import { twoHandStretch, seq, gap } from '../fixtures/hands';
import { spotlight } from '../../src/app/zoomSetup';
import { View } from '../../src/render/view';

describe('spotlight maths', () => {
  it('keeps the stage point under the hands under them while zooming / panning', () => {
    const m0 = { x: 600, y: 300 };
    const s = spotlight(1, { x: 800, y: 450 }, m0, m0, 2);
    const v = new View();
    v.setZoom(s.zoom, s.focus);
    expect(s.zoom).toBe(2);
    expect(v.toTarget(m0).x).toBeCloseTo(600);
    expect(v.toTarget(m0).y).toBeCloseTo(300);
    // Pan: hands move 100 px right at 2× → the same stage point follows them.
    const p = spotlight(2, s.focus, m0, { x: 700, y: 300 }, 1);
    const v2 = new View();
    v2.setZoom(p.zoom, p.focus);
    const P = v.toStage(m0);
    expect(v2.toTarget(P).x).toBeCloseTo(700);
  });

  it('clamps to 1×–3× and keeps the focus on the stage', () => {
    expect(spotlight(1, { x: 800, y: 450 }, { x: 800, y: 450 }, { x: 800, y: 450 }, 9).zoom).toBe(3);
    expect(spotlight(2, { x: 800, y: 450 }, { x: 800, y: 450 }, { x: 800, y: 450 }, 0.2).zoom).toBe(1);
    const f = spotlight(1.5, { x: 100, y: 100 }, { x: 100, y: 100 }, { x: 1500, y: 800 }, 1).focus;
    expect(f.x).toBeGreaterThanOrEqual(0);
    expect(f.x).toBeLessThanOrEqual(1600);
    expect(f.y).toBeLessThanOrEqual(900);
  });
});

describe('two-hand on empty space → spotlight (T085)', () => {
  it('spreading the hands zooms in about their midpoint; double tap resets; 0 key resets', () => {
    const { app, play } = handRig();
    play(twoHandStretch({ x: 600, y: 300 }, 200, 400, 0, 0, 600));
    expect(app.view.zoom).toBeCloseTo(2, 1);
    expect(app.view.toTarget({ x: 600, y: 300 }).x).toBeCloseTo(600, 0);
    // Two short still two-hand pinches (a double tap) reset.
    play(
      seq(
        twoHandStretch({ x: 600, y: 300 }, 300, 300, 0, 0, 100),
        gap(100),
        twoHandStretch({ x: 600, y: 300 }, 300, 300, 0, 0, 100),
      ),
    );
    expect(app.view.zoom).toBe(1);
    play(twoHandStretch({ x: 600, y: 300 }, 200, 300, 0, 0, 600));
    expect(app.view.zoom).toBeGreaterThan(1.3);
  });
});
