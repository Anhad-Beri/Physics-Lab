import type { EquipCtx, EquipmentDef, Hit, PropDef, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, PX_PER_M, STAGE_W } from '../core/units';
import { WaveGrid, type WaveSource } from '../physics/waveGrid';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

/** Grid cell (px): 5 by spec, coarser in performance mode (`setWaveCellPx`). */
let cellPx = 5;
export function setWaveCellPx(px: number): void {
  cellPx = clamp(Math.round(px), 3, 12);
}
export const waveCellPx = () => cellPx;

const HEADER = 26;
export type TankTemplate = 'single' | 'two' | 'double' | 'singleSlit';
export const TEMPLATES: { value: TankTemplate; label: string }[] = [
  { value: 'single', label: 'Single source' },
  { value: 'two', label: 'Two sources' },
  { value: 'double', label: 'Double slit' },
  { value: 'singleSlit', label: 'Single slit' },
];

export interface TankSource {
  /** Tank-relative px; `plane` sources drive the whole column at x. */
  x: number;
  y: number;
  phase: number;
  plane?: boolean;
}

export interface TankData extends Record<string, unknown> {
  origin: Vec;
  w: number;
  h: number;
  /** Wave speed (m/s). */
  c: number;
  /** Frequency (Hz) and amplitude shared by the sources. */
  f: number;
  A: number;
  template: TankTemplate;
  sources: TankSource[];
  /** Barrier polylines (tank-relative px). */
  barriers: Vec[][];
}

const td = (t: Thing): TankData => t.data as TankData;

interface Runtime {
  key: string;
  grid: WaveGrid;
  cell: number;
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  image?: ImageData;
}
const RT = new WeakMap<Thing, Runtime>();

/** Template layout for a w × h tank (sources and barrier polylines). */
export function templateLayout(
  tpl: TankTemplate,
  w: number,
  h: number,
): { sources: TankSource[]; barriers: Vec[][] } {
  const cy = h / 2;
  const wall = (x: number, gaps: [number, number][]): Vec[][] => {
    const out: Vec[][] = [];
    let y = 0;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (a > y)
        out.push([
          { x, y },
          { x, y: a },
        ]);
      y = b;
    }
    if (y < h)
      out.push([
        { x, y },
        { x, y: h },
      ]);
    return out;
  };
  switch (tpl) {
    case 'two':
      return {
        sources: [
          { x: w * 0.18, y: cy - 60, phase: 0 },
          { x: w * 0.18, y: cy + 60, phase: 0 },
        ],
        barriers: [],
      };
    case 'double':
      return {
        sources: [{ x: 70, y: cy, phase: 0, plane: true }],
        barriers: wall(w * 0.33, [
          [cy - 45, cy - 25],
          [cy + 25, cy + 45],
        ]),
      };
    case 'singleSlit':
      return {
        sources: [{ x: 70, y: cy, phase: 0, plane: true }],
        barriers: wall(w * 0.33, [[cy - 30, cy + 30]]),
      };
    default:
      return { sources: [{ x: w * 0.25, y: cy, phase: 0 }], barriers: [] };
  }
}

/** The tank's grid (rebuilt when its size, cell size or barriers change). */
export function tankGrid(t: Thing): WaveGrid {
  const d = td(t);
  const key = `${cellPx}|${d.w}|${d.h}|${JSON.stringify(d.barriers)}`;
  const rt = RT.get(t);
  if (rt?.key === key) return rt.grid;
  const nx = Math.max(8, Math.round(d.w / cellPx));
  const ny = Math.max(8, Math.round(d.h / cellPx));
  const grid = new WaveGrid(nx, ny, cellPx / PX_PER_M);
  for (const line of d.barriers)
    for (let k = 1; k < line.length; k++)
      grid.paintLine(
        { x: line[k - 1].x / cellPx, y: line[k - 1].y / cellPx },
        { x: line[k].x / cellPx, y: line[k].y / cellPx },
        2,
      );
  RT.set(t, { key, grid, cell: cellPx });
  return grid;
}

export function gridSources(t: Thing): WaveSource[] {
  const d = td(t);
  const cell = cellPx;
  return d.sources.map((s) => ({
    i: Math.round(s.x / cell),
    j: s.plane ? -1 : Math.round(s.y / cell),
    f: d.f,
    A: d.A,
    phase: s.phase,
  }));
}

/** Is a stage point inside the tank's water? */
export function inTank(t: Thing, p: Vec): boolean {
  const d = td(t);
  return p.x >= d.origin.x && p.x <= d.origin.x + d.w && p.y >= d.origin.y && p.y <= d.origin.y + d.h;
}

/** Barrier pen: add a stroke (stage px) to the tank as a barrier polyline. */
export function addBarrier(t: Thing, points: readonly Vec[]): void {
  const d = td(t);
  const line = points.map((p) => ({
    x: Math.round(clamp(p.x - d.origin.x, 0, d.w)),
    y: Math.round(clamp(p.y - d.origin.y, 0, d.h)),
  }));
  if (line.length === 1) line.push({ ...line[0] });
  d.barriers.push(line);
}

function heatmap(t: Thing, g: WaveGrid, A: number): HTMLCanvasElement | OffscreenCanvas | null {
  const rt = RT.get(t)!;
  if (!rt.canvas || rt.canvas.width !== g.nx || rt.canvas.height !== g.ny) {
    if (typeof OffscreenCanvas !== 'undefined') rt.canvas = new OffscreenCanvas(g.nx, g.ny);
    else if (typeof document !== 'undefined')
      rt.canvas = Object.assign(document.createElement('canvas'), { width: g.nx, height: g.ny });
    else return null;
    rt.image = new ImageData(g.nx, g.ny);
  }
  const img = rt.image!;
  const px = img.data;
  const inv = 1 / Math.max(1e-6, A);
  for (let k = 0; k < g.u.length; k++) {
    const o = k * 4;
    if (g.barrier[k]) {
      px[o] = 150;
      px[o + 1] = 152;
      px[o + 2] = 165;
      px[o + 3] = 255;
      continue;
    }
    const v = Math.max(-1, Math.min(1, g.u[k] * inv));
    // −1 deep blue → 0 mid blue → +1 white.
    if (v >= 0) {
      px[o] = 30 + 205 * v;
      px[o + 1] = 90 + 155 * v;
      px[o + 2] = 170 + 85 * v;
    } else {
      px[o] = 30 + 22 * v;
      px[o + 1] = 90 + 60 * v;
      px[o + 2] = 170 + 80 * v;
    }
    px[o + 3] = 255;
  }
  const c = rt.canvas!.getContext('2d') as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  c?.putImageData(img, 0, 0);
  return rt.canvas!;
}

const BOARD_PROPS: PropDef[] = [
  { key: 'template', label: 'Template', kind: 'select', options: TEMPLATES },
  { key: 'f', label: 'Frequency', kind: 'number', min: 0.5, max: 5, step: 0.1, unit: 'Hz' },
  { key: 'A', label: 'Amplitude', kind: 'number', min: 0.2, max: 2, step: 0.1 },
  { key: 'c', label: 'Wave speed', kind: 'number', min: 0.5, max: 3, step: 0.1, unit: 'm/s' },
  { key: 'addSource', label: '＋ Add source', kind: 'action' },
  { key: 'clearBarriers', label: '🧹 Clear barriers', kind: 'action' },
  { key: 'calm', label: '〰 Calm the water', kind: 'action' },
];

const tank: EquipmentDef = {
  type: 'waveTank',
  label: 'Wave tank',
  icon: '🌊',
  category: 'waves',
  synonyms: [
    'ripple tank',
    'wave tank',
    'water waves',
    'interference',
    'double slit',
    'diffraction',
    'ripples',
  ],
  hint: 'λ = c / f. Draw walls with the barrier pen; try the double-slit template.',
  layer: 'static',
  create(ctx, at, params = {}) {
    const w = clamp(num(params.w, 900), 200, STAGE_W - 40);
    const h = clamp(num(params.h, 500), 150, GROUND_Y - 80);
    const template = (
      TEMPLATES.some((x) => x.value === params.template) ? params.template : 'single'
    ) as TankTemplate;
    const layout = templateLayout(template, w, h);
    const d: TankData = {
      origin: (params.origin as Vec | undefined) ?? {
        x: clamp(Math.round(at.x - w / 2), 20, STAGE_W - w - 20),
        y: clamp(Math.round(at.y - h / 2), HEADER + 20, GROUND_Y - h - 10),
      },
      w,
      h,
      c: clamp(num(params.c, 1.5), 0.5, 3),
      f: clamp(num(params.f, 1), 0.5, 5),
      A: clamp(num(params.A, 1), 0.2, 2),
      template,
      sources: Array.isArray(params.sources)
        ? (JSON.parse(JSON.stringify(params.sources)) as TankSource[])
        : layout.sources,
      barriers: Array.isArray(params.barriers)
        ? (JSON.parse(JSON.stringify(params.barriers)) as Vec[][])
        : layout.barriers,
    };
    return makeThing(ctx, 'waveTank', 'Wave tank', d);
  },
  serialize: (t) => {
    const d = td(t);
    return baseSerialize(t, {
      origin: d.origin,
      w: d.w,
      h: d.h,
      c: d.c,
      f: d.f,
      A: d.A,
      template: d.template,
      sources: d.sources,
      barriers: d.barriers,
    });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(tank.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    tankGrid(t).step(dt, td(t).c, gridSources(t));
  },
  hitTest(t, p): Hit | null {
    const d = td(t);
    const o = d.origin;
    if (p.x < o.x - 8 || p.x > o.x + d.w + 8 || p.y < o.y - HEADER || p.y > o.y + d.h + 8) return null;
    const i = d.sources.findIndex((s) => !s.plane && Math.hypot(p.x - (o.x + s.x), p.y - (o.y + s.y)) < 16);
    if (i >= 0) return { thing: t, point: p, part: `src:${i}` };
    return { thing: t, point: p, part: 'tank' };
  },
  partAt(t, part) {
    const d = td(t);
    if (part.startsWith('src:')) {
      const s = d.sources[Number(part.slice(4))];
      if (s) return { x: d.origin.x + s.x, y: d.origin.y + s.y };
    }
    return { x: d.origin.x + d.w / 2, y: d.origin.y + d.h / 2 };
  },
  moveTo(t, p, part) {
    const d = td(t);
    if (part?.startsWith('src:')) {
      const s = d.sources[Number(part.slice(4))];
      if (s) {
        s.x = Math.round(clamp(p.x - d.origin.x, 15, d.w - 15));
        s.y = Math.round(clamp(p.y - d.origin.y, 15, d.h - 15));
      }
      return;
    }
    d.origin = {
      x: clamp(Math.round(p.x - d.w / 2), 20, STAGE_W - d.w - 20),
      y: clamp(Math.round(p.y - d.h / 2), HEADER + 20, GROUND_Y - d.h - 10),
    };
  },
  draw(c, t, rc) {
    const d = td(t);
    const o = d.origin;
    const g = tankGrid(t);
    c.save();
    c.fillStyle = 'rgba(14,20,32,.92)';
    c.strokeStyle = 'rgba(160,190,230,.5)';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect?.(o.x - 6, o.y - HEADER, d.w + 12, d.h + HEADER + 6, 8);
    c.fill();
    c.stroke();
    const img = heatmap(t, g, d.A);
    if (img) {
      c.imageSmoothingEnabled = true;
      c.drawImage(img as CanvasImageSource, o.x, o.y, d.w, d.h);
    }
    // Sources.
    for (const s of d.sources) {
      c.fillStyle = '#ffd166';
      if (s.plane) {
        c.fillRect(o.x + s.x - 2, o.y, 4, d.h);
        continue;
      }
      c.beginPath();
      c.arc(o.x + s.x, o.y + s.y, 7, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,.5)';
      c.lineWidth = 1.5;
      c.stroke();
    }
    const fs = (n: number) => `${Math.round(n * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.fillStyle = rc.theme.text;
    c.font = `600 ${fs(13)}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText('🌊 Wave tank', o.x + 4, o.y - HEADER / 2);
    c.textAlign = 'right';
    c.fillStyle = rc.theme.textDim;
    c.font = `500 ${fs(12)}`;
    c.fillText(`λ = c/f = ${(d.c / d.f).toFixed(2)} m`, o.x + d.w, o.y - HEADER / 2);
    // λ scale bar along the bottom.
    const lpx = (d.c / d.f) * PX_PER_M;
    if (lpx < d.w - 40) {
      const y = o.y + d.h - 14;
      const x0 = o.x + 20;
      c.strokeStyle = 'rgba(255,255,255,.85)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x0, y - 5);
      c.lineTo(x0, y + 5);
      c.moveTo(x0, y);
      c.lineTo(x0 + lpx, y);
      c.moveTo(x0 + lpx, y - 5);
      c.lineTo(x0 + lpx, y + 5);
      c.stroke();
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.fillText('λ', x0 + lpx / 2, y - 9);
    }
    c.restore();
  },
  props: BOARD_PROPS,
  getProp(t, key) {
    return td(t)[key];
  },
  setProp(t, key, value) {
    const d = td(t);
    if (key === 'template') {
      const tpl = (TEMPLATES.some((x) => x.value === value) ? value : 'single') as TankTemplate;
      const l = templateLayout(tpl, d.w, d.h);
      d.template = tpl;
      d.sources = l.sources;
      d.barriers = l.barriers;
      tankGrid(t).clear();
    } else if (key === 'f') d.f = clamp(Number(value), 0.5, 5);
    else if (key === 'A') d.A = clamp(Number(value), 0.2, 2);
    else if (key === 'c') d.c = clamp(Number(value), 0.5, 3);
    else if (key === 'addSource') {
      if (d.sources.length < 6)
        d.sources.push({
          x: Math.round(d.w * 0.25),
          y: Math.round((d.h * (0.2 + 0.15 * d.sources.length)) % d.h),
          phase: 0,
        });
    } else if (key === 'clearBarriers') d.barriers = [];
    else if (key === 'calm') tankGrid(t).clear();
  },
  readout(t, rc) {
    const d = td(t);
    return [
      `f = ${rc.fmt(d.f, 'Hz')}  ·  c = ${rc.fmt(d.c, 'm/s')}`,
      `λ = c / f = ${rc.fmt(d.c / d.f, 'm')}`,
    ];
  },
  position: (t) => {
    const d = td(t);
    return { x: d.origin.x + d.w / 2, y: d.origin.y + d.h / 2 };
  },
  radius: (t) => Math.max(td(t).w, td(t).h) / 2,
};

register(tank);
