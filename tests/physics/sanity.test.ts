import { describe, it, expect } from 'vitest';
import Matter from 'matter-js';

describe('physics sanity', () => {
  it('loads matter-js 0.19', () => {
    expect((Matter as unknown as { version: string }).version).toMatch(/^0\.19/);
  });
});
