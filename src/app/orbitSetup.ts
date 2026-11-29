import type { App } from './App';

/** The orbit sandbox ignores global gravity (spec 01 §5.9): adding one sets g = 0 and says so. */
export function setupOrbit(app: App): void {
  app.bus.on('thing:add', (e) => {
    if (e.type !== 'orbit' || app.world.gName === 'Space') return;
    app.setGravity(0, 'Space');
    app.toast('🪐 Orbit sandbox: gravity is now the planet’s pull (g = 0)', 'info');
  });
}
