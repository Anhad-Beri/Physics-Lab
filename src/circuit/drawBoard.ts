import type { RenderCtx, Vec } from '../core/types';
import { withAlpha } from '../render/draw';
import { CELL, gpKey, gpToPx, terminalCounts, type BoardData, type Part } from './board';
import type { CircuitSolution } from './mna';
import { brightness } from './model';

type G = CanvasRenderingContext2D;

/** Symbol size along the part (px): the rest of a two-cell part is lead wire. */
const SYM = 44;
/** Charge dot spacing (px). */
export const CHARGE_GAP = 20;

const WIRE = '#d9b37a';

function fontPx(rc: RenderCtx, px = 12) {
  return `600 ${Math.round(px * (rc.bigText ? 1.35 : 1))}px system-ui, sans-serif`;
}

/** Draw the board, parts, charges and meter readings. `phase` = charge offset per part (px). */
export function drawBoard(
  c: G,
  d: BoardData,
  sol: CircuitSolution | null,
  rc: RenderCtx,
  phase: Map<string, number>,
  selected: boolean,
): void {
  const W = d.cols * CELL;
  const H = d.rows * CELL;
  const o = d.origin;
  // Panel + header strip (drag the header to move the board).
  c.save();
  c.fillStyle = withAlpha(rc.theme.panel, 0.88);
  c.strokeStyle = selected ? rc.theme.accent : withAlpha(rc.theme.text, 0.25);
  c.lineWidth = selected ? 2 : 1;
  c.beginPath();
  c.roundRect(o.x - 14, o.y - 30, W + 28, H + 44, 10);
  c.fill();
  c.stroke();
  c.fillStyle = withAlpha(rc.theme.text, 0.7);
  c.font = fontPx(rc, 12);
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText('⚡ Circuit board', o.x - 4, o.y - 16);
  if (sol?.short) {
    c.fillStyle = rc.theme.danger;
    c.textAlign = 'right';
    c.fillText('⚠ short circuit', o.x + W, o.y - 16);
  }
  // Grid points.
  c.fillStyle = withAlpha(rc.theme.text, 0.18);
  for (let y = 0; y <= d.rows; y++)
    for (let x = 0; x <= d.cols; x++) {
      c.beginPath();
      c.arc(o.x + x * CELL, o.y + y * CELL, 1.6, 0, Math.PI * 2);
      c.fill();
    }
  // Parts.
  for (const p of d.parts) drawPart(c, d, p, sol, rc, p.id === d.sel && selected);
  // Junctions (3+ terminals) and free ends.
  const counts = terminalCounts(d);
  for (const [k, n] of counts) {
    const [x, y] = k.split(',').map(Number);
    const q = gpToPx(d, { x, y });
    c.beginPath();
    c.arc(q.x, q.y, n >= 3 ? 5 : n === 1 ? 4 : 3, 0, Math.PI * 2);
    c.fillStyle = n === 1 ? withAlpha(rc.theme.warn, 0.9) : WIRE;
    c.fill();
  }
  // Moving charges (conventional current a→b for I > 0; electrons the other way).
  if (sol) {
    c.fillStyle = d.electron ? '#7cc8ff' : '#ffe08a';
    for (const p of d.parts) {
      const r = sol.elements.get(p.id);
      if (!r || Math.abs(r.I) < 1e-4 || r.floating) continue;
      const a = gpToPx(d, p.a);
      const b = gpToPx(d, p.b);
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 1) continue;
      const off = (((phase.get(p.id) ?? 0) % CHARGE_GAP) + CHARGE_GAP) % CHARGE_GAP;
      for (let s = off; s < L; s += CHARGE_GAP) {
        c.beginPath();
        c.arc(a.x + ((b.x - a.x) * s) / L, a.y + ((b.y - a.y) * s) / L, 2.6, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  c.restore();
}

function drawPart(c: G, d: BoardData, p: Part, sol: CircuitSolution | null, rc: RenderCtx, sel: boolean) {
  const a = gpToPx(d, p.a);
  const b = gpToPx(d, p.b);
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const r = sol?.elements.get(p.id);
  c.save();
  c.translate(a.x, a.y);
  c.rotate(ang);
  // Highlight the selected part.
  if (sel) {
    c.strokeStyle = withAlpha(rc.theme.accent, 0.45);
    c.lineWidth = 14;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(L, 0);
    c.stroke();
  }
  c.strokeStyle = WIRE;
  c.lineWidth = 3;
  c.lineCap = 'round';
  const s0 = p.kind === 'wire' ? L : (L - SYM) / 2;
  // Leads.
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(s0, 0);
  if (p.kind !== 'wire') {
    c.moveTo(s0 + SYM, 0);
    c.lineTo(L, 0);
  }
  c.stroke();
  c.translate(s0 + SYM / 2, 0);
  const text = rc.theme.text;
  c.strokeStyle = text;
  c.fillStyle = text;
  c.lineWidth = 2.5;
  c.font = fontPx(rc, 11);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // Labels stay upright whatever the part's direction.
  const label = (s: string, y: number) => {
    c.save();
    c.translate(0, y);
    c.rotate(-ang);
    c.fillText(s, 0, 0);
    c.restore();
  };
  switch (p.kind) {
    case 'battery': {
      const warn = sol?.short && r && Math.abs(r.I) > 50;
      if (warn) {
        c.save();
        c.shadowColor = rc.theme.danger;
        c.shadowBlur = 18;
      }
      // Long plate = +, at the a side.
      c.beginPath();
      c.moveTo(-SYM / 2, 0);
      c.lineTo(-5, 0);
      c.moveTo(5, 0);
      c.lineTo(SYM / 2, 0);
      c.stroke();
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(-5, -15);
      c.lineTo(-5, 15);
      c.stroke();
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(5, -8);
      c.lineTo(5, 8);
      c.stroke();
      if (warn) c.restore();
      label('+', -22);
      label(`${p.V ?? 0} V`, 26);
      break;
    }
    case 'resistor':
      c.beginPath();
      c.rect(-SYM / 2, -8, SYM, 16);
      c.stroke();
      label(`${p.R} Ω`, 22);
      break;
    case 'bulb': {
      const P = r?.P ?? 0;
      const k = p.blown ? 0 : brightness(P);
      if (k > 0.01) {
        const gr = c.createRadialGradient(0, 0, 2, 0, 0, 40);
        gr.addColorStop(0, `rgba(255,240,170,${0.9 * k})`);
        gr.addColorStop(1, 'rgba(255,240,170,0)');
        c.fillStyle = gr;
        c.beginPath();
        c.arc(0, 0, 40, 0, Math.PI * 2);
        c.fill();
      }
      c.beginPath();
      c.arc(0, 0, 14, 0, Math.PI * 2);
      c.fillStyle = p.blown ? '#3a3f4a' : `rgba(255,236,150,${0.25 + 0.75 * k})`;
      c.fill();
      c.stroke();
      c.beginPath();
      if (p.blown) {
        c.moveTo(-6, -6);
        c.lineTo(6, 6);
        c.moveTo(6, -6);
        c.lineTo(-6, 6);
      } else {
        c.moveTo(-10, -10);
        c.lineTo(10, 10);
        c.moveTo(10, -10);
        c.lineTo(-10, 10);
      }
      c.stroke();
      c.fillStyle = text;
      label(p.blown ? 'blown!' : `${p.R} Ω`, 26);
      break;
    }
    case 'switch': {
      c.beginPath();
      c.moveTo(-SYM / 2, 0);
      c.lineTo(-12, 0);
      c.moveTo(12, 0);
      c.lineTo(SYM / 2, 0);
      c.stroke();
      c.beginPath();
      c.arc(-12, 0, 3, 0, Math.PI * 2);
      c.arc(12, 0, 3, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(-12, 0);
      if (p.closed) c.lineTo(12, 0);
      else c.lineTo(9, -15);
      c.stroke();
      label(p.closed ? 'on' : 'off', 18);
      break;
    }
    case 'ammeter':
    case 'voltmeter': {
      c.beginPath();
      c.arc(0, 0, 15, 0, Math.PI * 2);
      c.fillStyle = withAlpha(rc.theme.panel, 0.95);
      c.fill();
      c.stroke();
      c.fillStyle = text;
      label(p.kind === 'ammeter' ? 'A' : 'V', 0);
      const v = p.kind === 'ammeter' ? Math.abs(r?.I ?? 0) : Math.abs(r?.V ?? 0);
      c.fillStyle = rc.theme.accent;
      label(`${v.toFixed(2)} ${p.kind === 'ammeter' ? 'A' : 'V'}`, -26);
      break;
    }
    case 'wire':
      break;
  }
  c.restore();
}

/** Advance charge offsets: speed ∝ I (cap 400 px/s); electron flow reverses. */
export function advanceCharges(
  d: BoardData,
  sol: CircuitSolution,
  phase: Map<string, number>,
  dt: number,
): void {
  for (const p of d.parts) {
    const r = sol.elements.get(p.id);
    if (!r) continue;
    const v = Math.max(-400, Math.min(400, r.I * 60)) * (d.electron ? -1 : 1);
    phase.set(p.id, (phase.get(p.id) ?? 0) + v * dt);
  }
}

/** Centre of a part (stage px). */
export function partCentre(d: BoardData, p: Part): Vec {
  const a = gpToPx(d, p.a);
  const b = gpToPx(d, p.b);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export { gpKey };
