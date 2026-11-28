import { describe, it, expect, vi } from 'vitest';
import { Renderer } from '../../src/render/renderer';
import { View } from '../../src/render/view';
import { mockCtx } from '../fixtures/mockCanvas';
import type { Frame } from '../../src/render/frame';

describe('Renderer', () => {
  it('draws layers in order and isolates failures', () => {
    const r = new Renderer();
    const order: string[] = [];
    r.add({ name: 'b', order: 20, draw: () => order.push('b') });
    r.add({ name: 'a', order: 10, draw: () => order.push('a') });
    r.add({
      name: 'bad',
      order: 15,
      draw: () => {
        throw new Error('x');
      },
    });
    r.add({ name: 'off', order: 5, enabled: () => false, draw: () => order.push('off') });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    r.render(mockCtx(), View.fit(1600, 900), {} as Frame);
    r.render(mockCtx(), View.fit(1600, 900), {} as Frame);
    expect(order).toEqual(['a', 'b', 'a', 'b']);
    expect(r.errors).toBe(2);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    expect(r.layerNames).toEqual(['off', 'a', 'bad', 'b']);
  });
});
