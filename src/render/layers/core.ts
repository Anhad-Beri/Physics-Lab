import type { Thing } from '../../core/types';
import { clamp } from '../../core/math';
import { GROUND_Y, PX_PER_M, STAGE_H, STAGE_W } from '../../core/units';
import { fmtNum } from '../../core/format';
import { getDef } from '../../equipment/registry';
import { mainBody } from '../../equipment/base';
import { speedOf } from '../../equipment/readouts';
import { readoutFor } from '../../equipment/readoutFor';
import type { Frame } from '../frame';
import type { Layer } from '../renderer';
import { arrow, label, pathBody, roundRect } from '../draw';

const mono = (s: number) => `600 ${Math.round(12.5 * s)}px ui-monospace, Menlo, Consolas, monospace`;
const ts = (f: Frame) => (f.rc.bigText ? 1.35 : 1);

/** Theme background (gradient + faint 1 m grid lines). The camera is drawn by the compositor. */
export const backgroundLayer: Layer = {
  name: 'background',
  order: 10,
  enabled: (f) => f.drawBackground,
  draw(c, f) {
    const t = f.rc.theme;
    if (f.video && f.videoSize) {
      const { w, h } = f.videoSize;
      const s = Math.max(STAGE_W / w, STAGE_H / h);
      const dw = w * s;
      const dh = h * s;
      c.save();
      if (f.mirror) {
        c.translate(STAGE_W, 0);
        c.scale(-1, 1);
      }
      c.drawImage(f.video, (STAGE_W - dw) / 2, (STAGE_H - dh) / 2, dw, dh);
      c.restore();
      c.fillStyle = 'rgba(4,7,14,.16)';
      c.fillRect(0, 0, STAGE_W, STAGE_H);
      return;
    }
    const g = c.createLinearGradient(0, 0, 0, STAGE_H);
    g.addColorStop(0, t.bg);
    g.addColorStop(1, t.bg2);
    c.fillStyle = g;
    c.fillRect(0, 0, STAGE_W, STAGE_H);
    if (f.ext.boardTexture) {
      c.drawImage(f.ext.boardTexture as CanvasImageSource, 0, 0, STAGE_W, STAGE_H);
    }
    c.strokeStyle = t.grid;
    c.lineWidth = 1;
    c.beginPath();
    for (let x = 0; x <= STAGE_W; x += PX_PER_M) {
      c.moveTo(x + 0.5, 0);
      c.lineTo(x + 0.5, GROUND_Y);
    }
    for (let y = GROUND_Y; y > 0; y -= PX_PER_M) {
      c.moveTo(0, y + 0.5);
      c.lineTo(STAGE_W, y + 0.5);
    }
    c.stroke();
  },
};

/** Floor strip below the ground line. */
export const floorLayer: Layer = {
  name: 'floor',
  order: 35,
  draw(c, f) {
    const t = f.rc.theme;
    c.fillStyle = t.ground;
    c.fillRect(0, GROUND_Y, STAGE_W, STAGE_H - GROUND_Y);
    c.strokeStyle = t.groundLine;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, GROUND_Y + 1);
    c.lineTo(STAGE_W, GROUND_Y + 1);
    c.stroke();
  },
};

function drawThing(c: CanvasRenderingContext2D, t: Thing, f: Frame): void {
  const def = getDef(t.type);
  if (!def) return;
  if (t.hidden) {
    if (!f.rc.editMode) return;
    c.globalAlpha = 0.3;
  }
  try {
    def.draw(c, t, f.rc);
  } catch (e) {
    if (!(t as Thing & { _drawFailed?: boolean })._drawFailed) {
      (t as Thing & { _drawFailed?: boolean })._drawFailed = true;
      console.warn(`[render] draw ${t.type} failed`, e);
    }
  }
  c.globalAlpha = 1;
  if (f.selected === t.id) {
    const b = mainBody(t);
    const pulse = f.rc.reducedMotion ? 0 : Math.sin(f.rc.now / 300) * 0.5 + 0.5;
    c.strokeStyle = f.rc.theme.accent;
    c.lineWidth = 3 + pulse * 1.5;
    if (b && t.bodies.length) {
      pathBody(c, b);
      c.stroke();
    } else {
      const p = f.lab.position(t);
      const r = f.lab.radius(t);
      c.setLineDash([8, 6]);
      roundRect(c, p.x - r, p.y - r, r * 2, r * 2, 12);
      c.stroke();
      c.setLineDash([]);
    }
  }
}

export const thingsLayer: Layer = {
  name: 'things',
  order: 50,
  draw(c, f) {
    for (const t of f.lab.things) drawThing(c, t, f);
  },
};

/** Velocity arrows (prototype drawVectors). */
export const vectorsLayer: Layer = {
  name: 'vectors',
  order: 70,
  enabled: (f) => f.vectors,
  draw(c, f) {
    const w = 3 * ts(f);
    for (const t of f.lab.things) {
      if (t.hidden) continue;
      for (const b of t.bodies) {
        if (b.isStatic) continue;
        const v = speedOf(b);
        if (v < 0.25) continue;
        const s = Math.hypot(b.velocity.x, b.velocity.y);
        const len = clamp(v * 18, 14, 190);
        arrow(
          c,
          b.position.x,
          b.position.y,
          b.position.x + (b.velocity.x / s) * len,
          b.position.y + (b.velocity.y / s) * len,
          f.rc.theme.velocity,
          w,
        );
        if (f.ext.vectorLabels || f.selected === t.id) {
          c.font = mono(ts(f));
          c.fillStyle = f.rc.theme.velocity;
          c.textAlign = 'left';
          c.textBaseline = 'bottom';
          c.fillText(
            `v = ${fmtNum(v, 2)} m/s`,
            b.position.x + (b.velocity.x / s) * len + 6,
            b.position.y + (b.velocity.y / s) * len - 4,
          );
        }
        break;
      }
    }
  },
};

/** Readout box next to the selected thing. */
export const readoutLayer: Layer = {
  name: 'readout',
  order: 100,
  enabled: (f) => f.showReadout && !!f.selected,
  draw(c, f) {
    const t = f.selected ? f.lab.getThing(f.selected) : undefined;
    if (!t || t.hidden) return;
    const lines = readoutFor(t, f.rc);
    if (!lines?.length) return;
    const b = mainBody(t);
    const p = f.lab.position(t);
    const r = f.lab.radius(t);
    const x = b ? b.bounds.max.x + 16 : p.x + r + 16;
    const y = b ? b.bounds.min.y - 6 : p.y - r;
    label(c, x, y, lines, {
      font: mono(ts(f)),
      firstColor: f.rc.theme.accent,
      scale: ts(f),
      bg: f.rc.theme.panel,
      color: f.rc.theme.text,
    });
  },
};

/** Total horizontal momentum of dynamic things (kg·m/s). */
export function totalMomentum(f: Frame): number {
  let p = 0;
  for (const t of f.lab.things) {
    const b = mainBody(t);
    if (!b || b.isStatic || t.hidden) continue;
    p += (b.mass * b.velocity.x * 60) / PX_PER_M;
  }
  return p;
}

export const hudLayer: Layer = {
  name: 'hud',
  order: 110,
  draw(c, f) {
    const t = f.rc.theme;
    const s = ts(f);
    // Bottom-left: world state.
    const lines = [
      `g = ${fmtNum(f.rc.g, 3)} m/s² · ${f.gName}`,
      f.air ? '💨 Air resistance ON' : 'No air (vacuum)',
    ];
    if (f.showMomentum) lines.push(`Σp = ${fmtNum(totalMomentum(f), 3)} kg·m/s`);
    const lh = 18 * s;
    label(c, 14, STAGE_H - 8 - lines.length * lh - 14 * s, lines, {
      font: mono(s),
      scale: s,
      bg: t.panel,
      color: t.text,
    });
    // Bottom-right: 1 m scale bar.
    const x = STAGE_W - 130;
    const y = STAGE_H - 12;
    c.strokeStyle = t.text;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y - 6);
    c.lineTo(x, y);
    c.lineTo(x + PX_PER_M, y);
    c.lineTo(x + PX_PER_M, y - 6);
    c.stroke();
    c.font = `600 ${Math.round(12 * s)}px ${t.font}`;
    c.fillStyle = t.text;
    c.textAlign = 'center';
    c.textBaseline = 'bottom';
    c.fillText('1 m', x + PX_PER_M / 2, y - 4);
    // Top-centre caption card.
    if (f.caption) {
      const box = label(c, STAGE_W / 2, 18, [`${f.caption.title}   ✕`, f.caption.text], {
        center: true,
        font: `600 ${Math.round(15 * s)}px ${t.font}`,
        lh: 22,
        scale: s,
        firstColor: t.accent,
        bg: t.panel,
        color: t.text,
      });
      f.ext.captionRect = box;
    } else f.ext.captionRect = null;
    // Top-right badges.
    let by = 14;
    for (const b of f.badges) {
      c.font = `700 ${Math.round(15 * s)}px ${t.font}`;
      const w = c.measureText(b).width + 22 * s;
      roundRect(c, STAGE_W - w - 14, by, w, 30 * s, 15 * s);
      c.fillStyle = t.panel;
      c.fill();
      c.strokeStyle = t.accent2;
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = t.text;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(b, STAGE_W - w - 14 + 11 * s, by + 15 * s + 1);
      by += 38 * s;
    }
    // Centre flash (e.g. "+1/60 s").
    if (f.flash && f.rc.now < f.flash.until) {
      label(c, STAGE_W / 2, STAGE_H / 2 - 20, [f.flash.text], {
        center: true,
        font: `700 ${Math.round(18 * s)}px ${t.font}`,
        scale: s,
        bg: t.panel,
        color: t.text,
      });
    }
  },
};

export const CORE_LAYERS = [backgroundLayer, floorLayer, thingsLayer, vectorsLayer, readoutLayer, hudLayer];
