import { describe, it, expect } from 'vitest';
import { LogRing, formatDiagnostics } from '../../src/core/diagnostics';

describe('diagnostics (spec 09 §6)', () => {
  it('ring buffer keeps the last N lines', () => {
    const r = new LogRing(5);
    for (let i = 0; i < 12; i++) r.push('warn', `line ${i}`, i);
    expect(r.all().map((l) => l.text)).toEqual(['line 7', 'line 8', 'line 9', 'line 10', 'line 11']);
    expect(r.last(2).map((l) => l.text)).toEqual(['line 10', 'line 11']);
  });

  it('report has UA, features, state, settings without secrets, last log lines', () => {
    const r = new LogRing();
    r.push('error', 'boom', 0);
    const text = formatDiagnostics({
      version: '1.2.3',
      userAgent: 'TestUA/1',
      settings: { integrations: { anthropicKey: 'sk-ant-SECRET', model: 'm' }, display: { theme: 'dark' } },
      state: { recorder: 'idle', fps: 60 },
      features: { webCodecs: true, indexedDB: false },
      logs: r.last(50),
    });
    expect(text).toContain('LiveLab 1.2.3');
    expect(text).toContain('TestUA/1');
    expect(text).toContain('webCodecs: yes');
    expect(text).toContain('indexedDB: no');
    expect(text).toContain('recorder: idle');
    expect(text).toContain('ERROR boom');
    expect(text).toContain('"theme": "dark"');
    expect(text).not.toContain('SECRET');
  });
});
