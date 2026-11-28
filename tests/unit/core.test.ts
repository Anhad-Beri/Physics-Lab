import { describe, it, expect, vi } from 'vitest';
import * as U from '../../src/core/units';
import * as M from '../../src/core/math';
import { EventBus } from '../../src/core/events';
import { uid, seqIds } from '../../src/core/ids';
import { store, resetStore, isRecording } from '../../src/core/store';

describe('units', () => {
  it('px <-> m', () => {
    expect(U.pxToM(250)).toBe(2.5);
    expect(U.mToPx(1.6)).toBeCloseTo(160);
  });
  it('step velocity <-> m/s', () => {
    expect(U.stepVelToMs(10)).toBeCloseTo(6);
    expect(U.msToStepVel(U.stepVelToMs(7.3))).toBeCloseTo(7.3);
  });
  it('gravity to engine', () => {
    expect(U.gToEngine(9.81)).toBeCloseTo(0.981);
    expect(U.engineToG(U.gToEngine(1.62))).toBeCloseTo(1.62);
  });
  it('newton conversion is consistent with Matter gravity', () => {
    const m = 3;
    const g = 9.81;
    const matterGravityForce = m * U.gToEngine(g) * 0.001;
    expect(U.newtonsToMatter(m * g)).toBeCloseTo(matterGravityForce, 12);
    expect(U.matterToNewtons(U.newtonsToMatter(5))).toBeCloseTo(5);
  });
  it('height above ground', () => {
    expect(U.heightM(U.GROUND_Y)).toBe(0);
    expect(U.heightM(360)).toBe(5);
  });
});

describe('math', () => {
  it('vector ops', () => {
    expect(M.add(M.v(1, 2), M.v(3, 4))).toEqual({ x: 4, y: 6 });
    expect(M.len(M.v(3, 4))).toBe(5);
    expect(M.norm(M.v(0, 0))).toEqual({ x: 0, y: 0 });
    const r = M.rotate(M.v(1, 0), Math.PI / 2);
    expect(r.x).toBeCloseTo(0);
    expect(r.y).toBeCloseTo(1);
    expect(M.dot(M.perp(M.v(2, 5)), M.v(2, 5))).toBe(0);
  });
  it('segment distance', () => {
    expect(M.distToSegment(M.v(5, 5), M.v(0, 0), M.v(10, 0))).toBe(5);
    expect(M.distToSegment(M.v(-3, 4), M.v(0, 0), M.v(10, 0))).toBe(5);
  });
  it('polygon area/centroid/inside', () => {
    const sq = [M.v(0, 0), M.v(10, 0), M.v(10, 10), M.v(0, 10)];
    expect(Math.abs(M.polygonArea(sq))).toBe(100);
    expect(M.centroid(sq)).toEqual({ x: 5, y: 5 });
    expect(M.pointInPolygon(M.v(5, 5), sq)).toBe(true);
    expect(M.pointInPolygon(M.v(15, 5), sq)).toBe(false);
  });
  it('segment intersection', () => {
    expect(M.segmentsIntersect(M.v(0, 0), M.v(10, 10), M.v(0, 10), M.v(10, 0))).toBe(true);
    expect(M.segmentsIntersect(M.v(0, 0), M.v(1, 1), M.v(5, 5), M.v(6, 7))).toBe(false);
  });
  it('sig figs and angles', () => {
    expect(M.sigFig(9.8123, 3)).toBe(9.81);
    expect(M.sigFig(0.0012345, 2)).toBe(0.0012);
    expect(M.deg(M.rad(30))).toBeCloseTo(30);
    expect(M.clamp(5, 0, 3)).toBe(3);
  });
});

describe('events', () => {
  it('emits typed payloads, unsubscribes, once', () => {
    const bus = new EventBus();
    const h = vi.fn();
    const off = bus.on('toast', h);
    bus.emit('toast', { text: 'hi' });
    off();
    bus.emit('toast', { text: 'again' });
    expect(h).toHaveBeenCalledTimes(1);
    expect(h).toHaveBeenCalledWith({ text: 'hi' });
    const o = vi.fn();
    bus.once('release', o);
    bus.emit('release', { ids: ['a'] });
    bus.emit('release', { ids: ['b'] });
    expect(o).toHaveBeenCalledTimes(1);
  });
  it('isolates throwing handlers and supports onAny', () => {
    const bus = new EventBus();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const good = vi.fn();
    const any = vi.fn();
    bus.on('clock:pause', () => {
      throw new Error('boom');
    });
    bus.on('clock:pause', good);
    bus.onAny(any);
    bus.emit('clock:pause', {});
    expect(good).toHaveBeenCalled();
    expect(any).toHaveBeenCalledWith('clock:pause', {});
    warn.mockRestore();
  });
});

describe('ids and store', () => {
  it('unique ids', () => {
    const s = new Set(Array.from({ length: 1000 }, () => uid('x')));
    expect(s.size).toBe(1000);
    const next = seqIds('b');
    expect([next(), next()]).toEqual(['b1', 'b2']);
  });
  it('store reset and computed', () => {
    store.recorder.value = 'paused';
    expect(isRecording.value).toBe(true);
    resetStore();
    expect(isRecording.value).toBe(false);
    expect(store.tool.value).toBe('grab');
  });
});
