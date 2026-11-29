import { sigFig } from './math';

export interface Precision {
  /** Significant figures (2–5). */
  sigFigs: number;
  /** 'slash' → "3.2 m/s", 'index' → "3.2 m·s⁻¹" (spec 04 §11). */
  unitStyle: 'slash' | 'index';
  showFormulas: boolean;
}

export const defaultPrecision: Precision = { sigFigs: 3, unitStyle: 'slash', showFormulas: true };

const SUP: Record<string, string> = { '1': '¹', '2': '²', '3': '³', '4': '⁴' };
const FROM_SUP: Record<string, string> = { '²': '2', '³': '3', '⁴': '4' };

/** "m/s²" → "m·s⁻²", "kg·m/s" → "kg·m·s⁻¹", "N/m" → "N·m⁻¹" (units without '/' are unchanged). */
export function indexUnit(u: string): string {
  const i = u.indexOf('/');
  if (i < 0) return u;
  const num = u.slice(0, i);
  const den = u
    .slice(i + 1)
    .split('·')
    .map((part) => {
      const m = /^([^²³⁴]+)([²³⁴]?)$/.exec(part);
      if (!m) return part;
      return `${m[1]}⁻${SUP[FROM_SUP[m[2]] ?? '1']}`;
    });
  return [num, ...den].join('·');
}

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
  return (x, unit) => fmtUnit(x, unit && p.unitStyle === 'index' ? indexUnit(unit) : unit, p.sigFigs);
}

/**
 * Formulas off: "KE = ½mv² = 1.2 J" → "KE = 1.2 J" (per '·'-separated segment, so
 * "KE = 1 J  ·  PE = 2 J" is untouched).
 */
export function stripFormulas(line: string): string {
  return line
    .split(/(\s+·\s+)/)
    .map((seg) => {
      const parts = seg.split(' = ');
      return parts.length >= 3 ? `${parts[0]} = ${parts[parts.length - 1]}` : seg;
    })
    .join('');
}
