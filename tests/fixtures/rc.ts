import type { RenderCtx } from '../../src/core/types';
import { makeFmt } from '../../src/core/format';

/** Minimal RenderCtx for readout tests (no canvas). */
export function testRc(over: Partial<RenderCtx> = {}): RenderCtx {
  return {
    theme: {} as RenderCtx['theme'],
    now: 0,
    simTime: 0,
    selectedId: null,
    hoverId: null,
    bigText: false,
    recording: false,
    editMode: true,
    reducedMotion: true,
    pxScale: 1,
    g: 9.81,
    fmt: makeFmt(),
    ...over,
  };
}
