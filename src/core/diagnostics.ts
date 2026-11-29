/** In-memory log ring buffer + diagnostics report (spec 09 §6). Nothing leaves the machine unless copied. */
export interface LogLine {
  t: number;
  level: 'error' | 'warn' | 'info';
  text: string;
}

export class LogRing {
  private lines: LogLine[] = [];
  constructor(readonly capacity = 200) {}

  push(level: LogLine['level'], text: string, t = Date.now()): void {
    this.lines.push({ t, level, text: text.slice(0, 2000) });
    if (this.lines.length > this.capacity) this.lines.splice(0, this.lines.length - this.capacity);
  }

  last(n = 50): LogLine[] {
    return this.lines.slice(-n);
  }

  all(): LogLine[] {
    return [...this.lines];
  }

  clear(): void {
    this.lines = [];
  }
}

export const logRing = new LogRing();

const fmtArg = (a: unknown): string => {
  if (a instanceof Error)
    return `${a.name}: ${a.message}${a.stack ? `\n${a.stack.split('\n').slice(1, 4).join('\n')}` : ''}`;
  if (typeof a === 'string') return a;
  try {
    return JSON.stringify(a);
  } catch {
    return String(a);
  }
};

let installed = false;

/** Capture console warn/error/info and uncaught errors into the ring (idempotent). */
export function installLogCapture(ring = logRing): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  for (const level of ['error', 'warn', 'info'] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      ring.push(level, args.map(fmtArg).join(' '));
      orig(...args);
    };
  }
  window.addEventListener('error', (e) => ring.push('error', `uncaught: ${fmtArg(e.error ?? e.message)}`));
  window.addEventListener('unhandledrejection', (e) =>
    ring.push('error', `unhandled rejection: ${fmtArg(e.reason)}`),
  );
}

export interface DiagnosticsInput {
  version: string;
  userAgent: string;
  settings: unknown;
  state: Record<string, unknown>;
  features: Record<string, boolean>;
  logs: LogLine[];
}

/** Plain-text report for "Copy diagnostics" (API keys are never included). */
export function formatDiagnostics(d: DiagnosticsInput): string {
  const strip = (v: unknown): unknown =>
    JSON.parse(
      JSON.stringify(v ?? null, (k, val) => (/key|token|secret|password/i.test(k) && val ? '•••' : val)),
    );
  const lines = [
    `LiveLab ${d.version}`,
    `User agent: ${d.userAgent}`,
    `Time: ${new Date().toISOString()}`,
    '',
    'Features:',
    ...Object.entries(d.features).map(([k, v]) => `  ${k}: ${v ? 'yes' : 'no'}`),
    '',
    'State:',
    ...Object.entries(d.state).map(
      ([k, v]) => `  ${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`,
    ),
    '',
    'Settings:',
    JSON.stringify(strip(d.settings), null, 2),
    '',
    `Last ${d.logs.length} log lines:`,
    ...d.logs.map((l) => `${new Date(l.t).toISOString().slice(11, 23)} ${l.level.toUpperCase()} ${l.text}`),
  ];
  return lines.join('\n');
}
