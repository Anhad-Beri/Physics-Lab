import { describe, it, expect } from 'vitest';
import { AutoFramer, CritSpring, cropRect, framingFor, MAX_ZOOM, NEUTRAL } from '../../src/render/autoframe';

describe('auto-framing crop smoother (spec 07 §2)', () => {
  it('critically damped spring: reaches the target without overshoot', () => {
    const s = new CritSpring(0, 4);
    let max = 0;
    for (let i = 0; i < 120; i++) max = Math.max(max, s.step(1, 1 / 30));
    expect(max).toBeLessThanOrEqual(1 + 1e-9);
    expect(s.x).toBeGreaterThan(0.99);
    // About 63 % of the way after ~1/ω·2 s, i.e. smooth, not instant.
    const t = new CritSpring(0, 4);
    for (let i = 0; i < 3; i++) t.step(1, 1 / 30);
    expect(t.x).toBeLessThan(0.3);
  });

  it('frame-rate independent', () => {
    const a = new CritSpring(0, 4);
    const b = new CritSpring(0, 4);
    for (let i = 0; i < 30; i++) a.step(1, 1 / 30);
    for (let i = 0; i < 60; i++) b.step(1, 1 / 60);
    expect(a.x).toBeCloseTo(b.x, 6);
  });

  it('a small face far right → zoomed crop centred on it, face in the upper third', () => {
    const f = framingFor({ x: 0.7, y: 0.2, w: 0.08, h: 0.1 });
    expect(f.zoom).toBeCloseTo(2.5);
    expect(f.cx).toBeCloseTo(0.74);
    const r = cropRect(1280, 720, 16 / 9, f);
    const faceY = 0.25 * 720;
    expect((faceY - r.y) / r.h).toBeCloseTo(1 / 3, 1);
    expect(r.x + r.w).toBeLessThanOrEqual(1280);
    expect(framingFor({ x: 0.3, y: 0.1, w: 0.4, h: 0.6 }).zoom).toBe(1);
    expect(framingFor(null)).toEqual(NEUTRAL);
    expect(MAX_ZOOM).toBe(2.5);
  });

  it('crop stays inside the video for any aspect', () => {
    for (const aspect of [9 / 16, 0.6, 16 / 9, 2.4]) {
      const r = cropRect(1280, 720, aspect, { cx: 0.98, cy: 0.02, zoom: 1.7 });
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(1280 + 1e-9);
      expect(r.y + r.h).toBeLessThanOrEqual(720 + 1e-9);
      expect(r.w / r.h).toBeCloseTo(aspect);
    }
  });

  it('follows the face, then eases back to the whole frame when the face is lost', () => {
    const a = new AutoFramer();
    a.setFace({ x: 0.7, y: 0.2, w: 0.08, h: 0.1 });
    for (let i = 0; i < 90; i++) a.step(1 / 30, true);
    expect(a.current.zoom).toBeGreaterThan(2.3);
    for (let i = 0; i < 30; i++) a.step(1 / 30, false);
    expect(a.current.zoom).toBeGreaterThan(2.3); // brief loss: holds
    for (let i = 0; i < 150; i++) a.step(1 / 30, false);
    expect(a.current.zoom).toBeLessThan(1.1);
  });
});
