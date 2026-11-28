import { sigFig } from './math';

export interface Precision {
  /** Significant figures (2–5). */
  sigFigs: number;
  /** 'symbol' → "m/s", 'word' → "metres per second" (only used by inspect cards). */
  unitStyle: 'symbol' | 'word';
  showFormulas: boolean;
}

export const defaultPrecision: Precision = { sigFigs: 3, unitStyle: 'symbol', showFormulas: true };

/** Format with sig figs, avoiding "-0" and exponent noise. */
export function fmtNum(x: number, sig = 3): string {
  if (!Number.isFinite(x)) return x > 0 ? '∞' : x < 0 ? '−∞' : '—';
  if (Math.abs(x) < 1e-9) return '0';
  const v = sigFig(x, sig);
  const abs = Math.abs(v);
  if (abs >= 1e6 || abs < 1e-4) return v.toExponential(sig - 1).replace('-', '−');
  const decimals = Math.max(0, sig - 1 - Math.floor(Math.log10(abs)));
  return v.toFixed(Math.min(decimals, 6)).replace('-', '−');
}

export function fmtUnit(x: number, unit = '', sig = 3): string {
  const n = fmtNum(x, sig);
  return unit ? `${n} ${unit}` : n;
}

/** Mass in kg → "250 g" / "2 kg". */
export function massStr(m: number): string {
  if (m < 1) return `${Math.round(m * 1000)} g`;
  return `${Number.isInteger(m) ? m : +m.toFixed(2)} kg`;
}

export function makeFmt(p: Precision = defaultPrecision): (x: number, unit?: string) => string {
  return (x, unit) => fmtUnit(x, unit, p.sigFigs);
}
