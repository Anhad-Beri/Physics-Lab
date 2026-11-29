/** Lighting boost for dark rooms (spec 07 §2): a canvas filter applied when the camera is drawn. */
export interface LightingSettings {
  mode: 'off' | 'manual' | 'auto';
  brightness: number;
  contrast: number;
  saturation: number;
}

/** Target mean luma for auto (0–255). */
export const AUTO_LUMA_TARGET = 120;

/** Brightness factor that brings `luma` to the target, clamped to 0.6–2.2. */
export function autoBrightness(luma: number): number {
  if (!(luma > 0)) return 1;
  return Math.max(0.6, Math.min(2.2, AUTO_LUMA_TARGET / luma));
}

/** Mean Rec. 601 luma of RGBA pixels. */
export function meanLuma(px: Uint8ClampedArray): number {
  let s = 0;
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) s += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  return n ? s / n : 0;
}

/** CSS/canvas filter string ('' = none). `autoB` is the current auto brightness. */
export function lightingFilter(l: LightingSettings, autoB = 1): string {
  if (l.mode === 'off') return '';
  const b = l.mode === 'auto' ? autoB : l.brightness;
  const parts: string[] = [];
  if (Math.abs(b - 1) > 0.005) parts.push(`brightness(${b.toFixed(3)})`);
  if (Math.abs(l.contrast - 1) > 0.005) parts.push(`contrast(${l.contrast.toFixed(3)})`);
  if (Math.abs(l.saturation - 1) > 0.005) parts.push(`saturate(${l.saturation.toFixed(3)})`);
  return parts.join(' ');
}
