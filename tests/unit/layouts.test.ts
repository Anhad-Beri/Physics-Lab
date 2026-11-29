import { describe, it, expect } from 'vitest';
import {
  actionTarget,
  ACTION_MIN_W,
  bubbleRect,
  planLayout,
  smoothRect,
  VERTICAL_STAGE_ASPECT,
} from '../../src/render/layouts';

describe('layout plans (spec 07 §1)', () => {
  it('full: camera fills the frame under a 1:1 stage; theme background only without a camera', () => {
    const p = planLayout('full', 1280, 720, { hasCamera: true });
    expect(p.camera).toEqual({ rect: { x: 0, y: 0, w: 1280, h: 720 }, shape: 'rect', under: true });
    expect(p.stage?.themeBg).toBe(false);
    expect(planLayout('full', 1280, 720, { hasCamera: false }).stage?.themeBg).toBe(true);
  });

  it('board: stage fills, teacher in a 22 % bubble at the chosen corner', () => {
    const p = planLayout('board', 1280, 720, { hasCamera: true, corner: 'bl' });
    expect(p.stage?.rect).toEqual({ x: 0, y: 0, w: 1280, h: 720 });
    expect(p.camera?.shape).toBe('bubble');
    expect(p.camera?.rect.h).toBe(Math.round(720 * 0.22));
    expect(p.camera!.rect.x).toBeLessThan(100);
    expect(p.camera!.rect.y).toBeGreaterThan(500);
    expect(bubbleRect({ x: 0, y: 0, w: 1280, h: 720 }, 'tr').y).toBeLessThan(50);
  });

  it('side: teacher left 40 %, stage right 60 %; a side slide takes the left panel', () => {
    const p = planLayout('side', 1280, 720, { hasCamera: true });
    expect(p.camera?.rect).toEqual({ x: 0, y: 0, w: 512, h: 720 });
    expect(p.stage?.rect).toEqual({ x: 512, y: 0, w: 768, h: 720 });
    const s = planLayout('side', 1280, 720, { hasCamera: true, sideSlide: true });
    expect(s.slide).toEqual({ x: 0, y: 0, w: 512, h: 720 });
    expect(s.camera?.shape).toBe('bubble');
  });

  it('teacher: camera only, stage reduced to chalk', () => {
    const p = planLayout('teacher', 1280, 720, { hasCamera: true });
    expect(p.chalkOnly).toBe(true);
    expect(p.camera?.under).toBe(true);
  });

  it('vertical: 9:16 frame, teacher top 40 %, stage bottom 60 % (pillarboxed in a landscape target)', () => {
    const v = planLayout('vertical', 1080, 1920, { hasCamera: true });
    expect(v.camera?.rect).toEqual({ x: 0, y: 0, w: 1080, h: 768 });
    expect(v.stage?.rect).toEqual({ x: 0, y: 768, w: 1080, h: 1152 });
    expect(v.stage?.mode).toBe('cover');
    const l = planLayout('vertical', 1600, 900, { hasCamera: true });
    expect(l.frame.w / l.frame.h).toBeCloseTo(9 / 16);
    expect(l.frame.x).toBeGreaterThan(0);
  });
});

describe('vertical action region', () => {
  it('covers the moving things, ≥ 6 m wide, with the stage band aspect, inside the stage', () => {
    const r = actionTarget([{ at: { x: 300, y: 500 }, r: 30 }])!;
    expect(r.w).toBeGreaterThanOrEqual(ACTION_MIN_W);
    expect(r.w / r.h).toBeCloseTo(VERTICAL_STAGE_ASPECT);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x).toBeLessThanOrEqual(300 - 30);
    expect(r.y + r.h).toBeLessThanOrEqual(900);
    const wide = actionTarget([
      { at: { x: 100, y: 700 }, r: 20 },
      { at: { x: 1500, y: 700 }, r: 20 },
    ])!;
    expect(wide.w).toBeLessThanOrEqual(1600);
    expect(actionTarget([])).toBeNull();
  });

  it('smooths toward the target', () => {
    const a = { x: 0, y: 0, w: 600, h: 640 };
    const b = { x: 100, y: 0, w: 600, h: 640 };
    let c = a;
    for (let i = 0; i < 60; i++) c = smoothRect(c, b);
    expect(c.x).toBeGreaterThan(95);
    expect(smoothRect(a, b).x).toBeLessThan(20);
  });
});
