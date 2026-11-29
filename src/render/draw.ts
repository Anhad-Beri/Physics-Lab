import type Matter from 'matter-js';
import type { Vec } from '../core/types';
import { clamp } from '../core/math';
import { STAGE_H, STAGE_W } from '../core/units';

type G = CanvasRenderingContext2D;

export function roundRect(c: G, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

export function pathBody(c: G, b: Matter.Body): void {
  c.beginPath();
  const r = (b as Matter.Body & { circleRadius?: number }).circleRadius;
  if (r) {
    c.arc(b.position.x, b.position.y, r, 0, Math.PI * 2);
    return;
  }
  for (const part of b.parts.length > 1 ? b.parts.slice(1) : [b]) {
    const v = part.vertices;
    c.moveTo(v[0].x, v[0].y);
    for (let i = 1; i < v.length; i++) c.lineTo(v[i].x, v[i].y);
    c.closePath();
  }
}

export function shade(hex: string, p: number): string {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  const full = h.length === 3 ? h.replace(/./g, (ch) => ch + ch) : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return hex;
  const f = (v: number) => clamp(Math.round(p < 0 ? v * (1 + p) : v + (255 - v) * p), 0, 255);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function withAlpha(hex: string, a: number): string {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  const full = h.length === 3 ? h.replace(/./g, (ch) => ch + ch) : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return hex;
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

export function ballFill(c: G, x: number, y: number, r: number, color: string): CanvasGradient {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.18, color);
  g.addColorStop(1, shade(color, -0.45));
  return g;
}

/** Line-width multiplier for the current look: big text ×1.35, high contrast ×1.6. */
export function lineScale(rc: { bigText: boolean; theme: { lineBoost?: number } }): number {
  return (rc.bigText ? 1.35 : 1) * (rc.theme.lineBoost ?? 1);
}

export function arrow(c: G, x1: number, y1: number, x2: number, y2: number, color: string, w = 3): void {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const head = Math.min(12 + w, Math.max(6, len * 0.6));
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2 - Math.cos(a) * head * 0.5, y2 - Math.sin(a) * head * 0.5);
  c.stroke();
  c.beginPath();
  c.moveTo(x2 + 2 * Math.cos(a), y2 + 2 * Math.sin(a));
  c.lineTo(x2 - head * Math.cos(a - 0.42), y2 - head * Math.sin(a - 0.42));
  c.lineTo(x2 - head * Math.cos(a + 0.42), y2 - head * Math.sin(a + 0.42));
  c.closePath();
  c.fill();
}

export interface LabelOpts {
  font?: string;
  lh?: number;
  bg?: string;
  color?: string;
  firstColor?: string;
  center?: boolean;
  scale?: number;
}

/** Rounded label box with lines of text, clamped to the stage. Returns the box. */
export function label(
  c: G,
  x: number,
  y: number,
  lines: string[],
  o: LabelOpts = {},
): { x: number; y: number; w: number; h: number } {
  const s = o.scale ?? 1;
  c.font = o.font ?? `600 ${Math.round(13 * s)}px system-ui, sans-serif`;
  const lh = (o.lh ?? 18) * s;
  const pad = 8 * s;
  const w = Math.max(...lines.map((l) => c.measureText(l).width), 10) + pad * 2;
  const h = lines.length * lh + pad * 2 - 3;
  const X = clamp(o.center ? x - w / 2 : x, 6, STAGE_W - w - 6);
  const Y = clamp(y, 6, STAGE_H - h - 6);
  roundRect(c, X, Y, w, h, 9 * s);
  c.fillStyle = o.bg ?? 'rgba(8,11,19,.74)';
  c.fill();
  c.textAlign = 'left';
  c.textBaseline = 'top';
  lines.forEach((l, i) => {
    c.fillStyle = i === 0 && o.firstColor ? o.firstColor : (o.color ?? '#eef1f7');
    c.fillText(l, X + pad, Y + pad + i * lh - 1);
  });
  return { x: X, y: Y, w, h };
}

/** Small pill tag (e.g. mass under a ball). */
export function tag(
  c: G,
  x: number,
  y: number,
  text: string,
  scale = 1,
  bg = 'rgba(8,11,19,.7)',
  fg = '#e8edf7',
): void {
  c.font = `600 ${Math.round(12 * scale)}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'top';
  const tw = c.measureText(text).width + 12 * scale;
  roundRect(c, x - tw / 2, y, tw, 18 * scale, 9 * scale);
  c.fillStyle = bg;
  c.fill();
  c.fillStyle = fg;
  c.fillText(text, x, y + 3 * scale);
}

export function zigzag(c: G, a: Vec, b: Vec, coils = 12, amp = 12): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  c.beginPath();
  c.moveTo(a.x, a.y);
  const lead = Math.min(14, len * 0.1);
  c.lineTo(a.x + (dx / len) * lead, a.y + (dy / len) * lead);
  for (let i = 1; i < coils * 2; i++) {
    const f = (lead + ((len - 2 * lead) * i) / (coils * 2)) / len;
    const s = i % 2 ? 1 : -1;
    c.lineTo(a.x + dx * f + nx * amp * s, a.y + dy * f + ny * amp * s);
  }
  c.lineTo(b.x - (dx / len) * lead, b.y - (dy / len) * lead);
  c.lineTo(b.x, b.y);
  c.stroke();
}

/** Structure colour of a theme (rods, anchors, platforms). */
export const structureOf = (t: { structure?: string }) => t.structure ?? '#e8eeff';

export function drawAnchor(c: G, p: Vec, color = '#c9d1e3'): void {
  c.fillStyle = color;
  roundRect(c, p.x - 22, p.y - 8, 44, 8, 3);
  c.fill();
  c.beginPath();
  c.arc(p.x, p.y, 5, 0, Math.PI * 2);
  c.fillStyle = '#fff';
  c.fill();
}

/** Soft drop shadow toward the floor under a thing. */
/** Outline width of solid objects (spec 07 §7: consistent 2 px outlines). */
export const OUTLINE = 2;

export function floorShadow(c: G, x: number, w: number, groundY: number, heightPx: number): void {
  const k = clamp(1 - heightPx / 600, 0.15, 1);
  c.save();
  c.fillStyle = `rgba(0,0,0,${0.28 * k})`;
  c.beginPath();
  c.ellipse(x, groundY - 2, (w / 2) * (0.6 + 0.4 * k), 5 * k + 2, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** Honesty footnotes (spec 04 §11): "simulated", "scaled for visibility". */
export const SIMULATED = 'simulated';
export const SCALED = 'scaled for visibility';

export function footnote(
  c: G,
  x: number,
  y: number,
  text: string,
  color: string,
  big = false,
  align: CanvasTextAlign = 'left',
): void {
  c.save();
  c.font = `italic ${big ? 13 : 10}px system-ui, sans-serif`;
  c.fillStyle = color;
  c.globalAlpha = 0.75;
  c.textAlign = align;
  c.textBaseline = 'bottom';
  c.fillText(text, x, y);
  c.restore();
}
