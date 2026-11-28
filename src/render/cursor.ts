import type { Vec } from '../core/types';

export type CursorStyle = 'ring' | 'dot' | 'glow' | 'hidden';

export interface CursorDraw {
  at: Vec;
  pinching: boolean;
  /** 0–1 progress of a pinch hold (menu) or pose hold. */
  progress: number;
  /** Small icon next to the cursor (pose being held, active tool). */
  icon?: string;
  tips?: Vec[];
  landmarks?: Vec[];
  isMouse: boolean;
  locked?: boolean;
}

/** Draws one hand cursor. Coordinates are in the context's current space; `s` scales sizes. */
export function drawCursor(
  c: CanvasRenderingContext2D,
  d: CursorDraw,
  style: CursorStyle,
  accent: string,
  s = 1,
): void {
  if (style === 'hidden') return;
  const { x, y } = d.at;
  // Hold / dwell progress ring.
  if (d.progress > 0.02) {
    c.beginPath();
    c.arc(x, y, 26 * s, -Math.PI / 2, -Math.PI / 2 + d.progress * Math.PI * 2);
    c.strokeStyle = accent;
    c.lineWidth = 4 * s;
    c.lineCap = 'round';
    c.stroke();
  }
  if (d.icon) {
    c.font = `${Math.round(18 * s)}px serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(d.icon, x + 24 * s, y - 24 * s);
  }
  if (d.isMouse) return; // the OS pointer is visible for the mouse
  if (style === 'glow' && d.landmarks?.length) {
    c.save();
    c.fillStyle = 'rgba(124,240,197,.12)';
    c.shadowColor = accent;
    c.shadowBlur = 18 * s;
    c.beginPath();
    for (const p of d.landmarks) {
      c.moveTo(p.x + 9 * s, p.y);
      c.arc(p.x, p.y, 9 * s, 0, Math.PI * 2);
    }
    c.fill();
    c.restore();
  }
  if (d.tips && style !== 'dot') {
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (const p of d.tips) {
      c.beginPath();
      c.arc(p.x, p.y, 3.5 * s, 0, Math.PI * 2);
      c.fill();
    }
  }
  const r = (style === 'dot' ? 6 : d.pinching ? 11 : 16) * s;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  if (d.pinching || style === 'dot') {
    c.fillStyle = style === 'dot' ? accent : 'rgba(124,240,197,.35)';
    c.fill();
  }
  c.strokeStyle = d.locked ? 'rgba(255,207,90,.9)' : d.pinching ? accent : 'rgba(255,255,255,.92)';
  c.lineWidth = 3 * s;
  c.stroke();
  if (d.locked) {
    c.font = `${Math.round(14 * s)}px serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('🔒', x, y - 26 * s);
  }
}
