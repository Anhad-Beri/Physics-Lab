import type { EquipCtx, EquipmentDef, Hit, SerializedThing, Thing, Vec } from '../core/types';
import { clamp } from '../core/math';
import { GROUND_Y, STAGE_W } from '../core/units';
import { pitchHue, ringInterval } from '../audio/analysis';
import { RING_GROW } from '../audio/soundRings';
import { applyBase, baseSerialize, makeThing, num } from './base';
import { register } from './registry';

/**
 * Speaker (spec 01 §5.6): a tone at f (100–2000 Hz) drawn with the same sound-ring visual as the
 * teacher's voice (pitch → ring spacing and colour). "Audible" plays it through WebAudio (off by
 * default, volume capped); see app/speakerSetup.ts.
 */
interface SpeakerData extends Record<string, unknown> {
  at: Vec;
  f: number;
  audible: boolean;
  /** 0–1 (scaled by TONE_MAX_GAIN). */
  volume: number;
  /** Facing angle (rad). */
  angle: number;
}

interface Runtime {
  t: number;
  lastEmit: number;
  /** Ring birth times (s). */
  rings: number[];
}

const MAX_R = 700;
const SPREAD = (70 * Math.PI) / 180;
const sp = (t: Thing): SpeakerData => t.data as SpeakerData;
const RT = new WeakMap<Thing, Runtime>();
function rt(t: Thing): Runtime {
  let r = RT.get(t);
  if (!r) {
    r = { t: 0, lastEmit: -1e9, rings: [] };
    RT.set(t, r);
  }
  return r;
}

/** Distance (px) between successive rings at frequency hz: growth speed × emission interval. */
export const speakerRingSpacing = (hz: number): number => (RING_GROW * ringInterval(hz)) / 1000;

/** Current ring radii (px), newest first. */
export function speakerRings(t: Thing): number[] {
  const r = rt(t);
  return r.rings.map((b) => (r.t - b) * RING_GROW).sort((a, b) => a - b);
}

const speaker: EquipmentDef = {
  type: 'speaker',
  label: 'Speaker',
  icon: '🔊',
  category: 'waves',
  synonyms: ['loudspeaker', 'tone', 'tone generator', 'signal generator', 'sound source', 'buzzer'],
  hint: 'Higher pitch → rings closer together. Turn on "Audible" to hear it (volume capped).',
  layer: 'static',
  create(ctx, at, params = {}) {
    const d: SpeakerData = {
      at: (params.at as Vec | undefined) ?? {
        x: clamp(Math.round(at.x), 40, STAGE_W - 40),
        y: clamp(Math.round(at.y), 60, GROUND_Y - 40),
      },
      f: clamp(num(params.f, 440), 100, 2000),
      audible: params.audible === true,
      volume: clamp(num(params.volume, 0.5), 0, 1),
      angle: num(params.angle, 0),
    };
    return makeThing(ctx, 'speaker', 'Speaker', d);
  },
  serialize: (t) => {
    const d = sp(t);
    return baseSerialize(t, { at: d.at, f: d.f, audible: d.audible, volume: d.volume, angle: d.angle });
  },
  deserialize(ctx: EquipCtx, s: SerializedThing) {
    return applyBase(speaker.create(ctx, { x: s.x, y: s.y }, s.data), s);
  },
  step(t, dt) {
    const r = rt(t);
    r.t += dt;
    if ((r.t - r.lastEmit) * 1000 >= ringInterval(sp(t).f)) {
      r.lastEmit = r.t;
      r.rings.push(r.t);
    }
    r.rings = r.rings.filter((b) => (r.t - b) * RING_GROW < MAX_R);
  },
  hitTest(t, p): Hit | null {
    const a = sp(t).at;
    return Math.hypot(p.x - a.x, p.y - a.y) < 34 ? { thing: t, point: p, part: 'speaker' } : null;
  },
  moveTo(t, p) {
    sp(t).at = { x: clamp(Math.round(p.x), 40, STAGE_W - 40), y: clamp(Math.round(p.y), 60, GROUND_Y - 40) };
  },
  draw(c, t, rc) {
    const d = sp(t);
    const { x, y } = d.at;
    const hue = pitchHue(d.f);
    c.save();
    c.lineWidth = 3;
    for (const R of speakerRings(t)) {
      if (R < 30) continue;
      const life = 1 - R / MAX_R;
      c.strokeStyle = `hsla(${hue},85%,65%,${0.85 * life})`;
      c.beginPath();
      c.arc(x, y, R, d.angle - SPREAD, d.angle + SPREAD);
      c.stroke();
    }
    // Speaker body: box + cone, facing `angle`.
    c.translate(x, y);
    c.rotate(d.angle);
    c.fillStyle = '#2b3340';
    c.strokeStyle = '#9aa4b2';
    c.lineWidth = 2;
    c.fillRect(-26, -16, 18, 32);
    c.strokeRect(-26, -16, 18, 32);
    c.beginPath();
    c.moveTo(-8, -10);
    c.lineTo(14, -26);
    c.lineTo(14, 26);
    c.lineTo(-8, 10);
    c.closePath();
    c.fillStyle = '#3a4352';
    c.fill();
    c.stroke();
    c.restore();
    c.save();
    const fs = (n: number) => `${Math.round(n * (rc.bigText ? 1.3 : 1))}px system-ui, sans-serif`;
    c.font = `600 ${fs(12)}`;
    c.textAlign = 'center';
    c.fillStyle = rc.theme.text;
    c.fillText(`${Math.round(d.f)} Hz${d.audible ? ' 🔊' : ''}`, x, y + 44);
    c.restore();
  },
  props: [
    { key: 'f', label: 'Frequency', kind: 'number', min: 100, max: 2000, step: 10, unit: 'Hz' },
    { key: 'audible', label: 'Audible', kind: 'toggle' },
    { key: 'volume', label: 'Volume', kind: 'number', min: 0, max: 1, step: 0.05 },
    { key: 'angle', label: 'Facing', kind: 'number', min: -3.14, max: 3.14, step: 0.1, unit: 'rad' },
  ],
  getProp(t, key) {
    return sp(t)[key];
  },
  setProp(t, key, value) {
    const d = sp(t);
    if (key === 'f') d.f = clamp(Number(value), 100, 2000);
    else if (key === 'audible') d.audible = Boolean(value);
    else if (key === 'volume') d.volume = clamp(Number(value), 0, 1);
    else if (key === 'angle') d.angle = Number(value) || 0;
  },
  readout(t, rc) {
    const d = sp(t);
    return [
      `f = ${rc.fmt(d.f, 'Hz')}  ·  λ in air = 343/f = ${rc.fmt(343 / d.f, 'm')}`,
      `rings ${Math.round(speakerRingSpacing(d.f))} px apart (visual)${d.audible ? '  ·  audible' : ''}`,
    ];
  },
  position: (t) => ({ ...sp(t).at }),
  radius: () => 34,
  twoHand(t, g) {
    const d = sp(t);
    d.angle = (Number(g.start.props.angle) + (g.rotation * Math.PI) / 180) % (Math.PI * 2);
    return `${Math.round((d.angle * 180) / Math.PI)}°`;
  },
};

register(speaker);
