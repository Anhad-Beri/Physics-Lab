import { describe, it, expect, afterEach } from 'vitest';
import '../../src/equipment';
import { App } from '../../src/app/App';
import { EventBus } from '../../src/core/events';
import { applySettings } from '../../src/app/applySettings';
import { settings, updateSettings, resetGroup } from '../../src/core/settings';
import { indexUnit, makeFmt, stripFormulas } from '../../src/core/format';
import { readoutFor } from '../../src/equipment/readoutFor';
import { setupInspect, inspect, INSPECT_LINGER_MS } from '../../src/app/inspectSetup';

afterEach(() => {
  resetGroup('display');
});

describe('precision and honesty (spec 04 §11)', () => {
  it('unit style: m/s ↔ m·s⁻¹', () => {
    expect(indexUnit('m/s')).toBe('m·s⁻¹');
    expect(indexUnit('m/s²')).toBe('m·s⁻²');
    expect(indexUnit('kg·m/s')).toBe('kg·m·s⁻¹');
    expect(indexUnit('N/m')).toBe('N·m⁻¹');
    expect(indexUnit('J')).toBe('J');
    const f = makeFmt({ sigFigs: 2, unitStyle: 'index', showFormulas: true });
    expect(f(3.214, 'm/s')).toBe('3.2 m·s⁻¹');
  });

  it('formulas off keeps just the value, segment by segment', () => {
    expect(stripFormulas('KE = ½mv² = 1.20 J')).toBe('KE = 1.20 J');
    expect(stripFormulas('T = 2π√(L/g) = 2.98 s')).toBe('T = 2.98 s');
    expect(stripFormulas('KE = 1 J  ·  PE = 2 J')).toBe('KE = 1 J  ·  PE = 2 J');
    expect(stripFormulas('m = 2 kg')).toBe('m = 2 kg');
  });

  it('changing sig figs (and the formula / unit-style settings) updates readouts', () => {
    const app = new App({ bus: new EventBus(), manual: true });
    const ball = app.lab.add('ball', { x: 300, y: 300 }, {});
    for (let i = 0; i < 37; i++) app.simStep();
    const line = () => readoutFor(ball, app.renderCtx()).find((l) => l.startsWith('v = '))!;
    updateSettings('display', { sigFigs: 2 });
    applySettings(app, settings.value);
    const two = line();
    updateSettings('display', { sigFigs: 4 });
    applySettings(app, settings.value);
    const four = line();
    expect(two).not.toBe(four);
    expect(two).toMatch(/^v = \d\.\d m\/s$/);
    expect(four).toMatch(/^v = \d\.\d{3} m\/s$/);
    updateSettings('display', { unitStyle: 'index' });
    applySettings(app, settings.value);
    expect(line()).toMatch(/m·s⁻¹$/);
    const ke = () => readoutFor(ball, app.renderCtx()).find((l) => l.startsWith('KE'))!;
    expect(ke()).toContain('½mv²');
    updateSettings('display', { formulas: false });
    applySettings(app, settings.value);
    expect(ke()).not.toContain('½mv²');
    expect(app.renderCtx().footnotes).toBe(true);
    updateSettings('display', { simulatedFootnotes: false });
    applySettings(app, settings.value);
    expect(app.renderCtx().footnotes).toBe(false);
  });
});

describe('inspect cards (spec 04 §10)', () => {
  it('inspecting a point shows the thing; the card lingers 0.8 s then goes', () => {
    const app = new App({ bus: new EventBus(), manual: true });
    setupInspect(app);
    const ball = app.lab.add('ball', { x: 300, y: 300 }, {});
    app.lab.world.engine.gravity.y = 0;
    app.commands.run('inspect', { x: 300, y: 300 });
    expect(inspect.value?.thingId).toBe(ball.id);
    const t0 = app.now;
    const tick = () => {
      for (const h of app.hooks.frame) h({} as Parameters<typeof h>[0]);
    };
    tick();
    expect(inspect.value).not.toBeNull();
    app.now = t0 + INSPECT_LINGER_MS + 50;
    tick();
    expect(inspect.value).toBeNull();
  });
});
