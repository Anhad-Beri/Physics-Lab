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

/** MediaPipe hand skeleton (landmark index pairs). */
export const HAND_BONES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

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
  if (style === 'glow' && d.landmarks && d.landmarks.length >= 21) {
    // Soft hand silhouette: thick glowing bones + palm.
    const L = d.landmarks;
    c.save();
    c.shadowColor = accent;
    c.shadowBlur = 18 * s;
    c.strokeStyle = 'rgba(124,240,197,.22)';
    c.lineWidth = 16 * s;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    for (const [a, b] of HAND_BONES) {
      c.moveTo(L[a].x, L[a].y);
      c.lineTo(L[b].x, L[b].y);
    }
    c.stroke();
    c.fillStyle = 'rgba(124,240,197,.16)';
    c.beginPath();
    for (const i of [0, 1, 5, 9, 13, 17]) (i ? c.lineTo : c.moveTo).call(c, L[i].x, L[i].y);
    c.closePath();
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
