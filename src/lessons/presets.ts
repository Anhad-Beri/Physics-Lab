import { EventBus } from '../core/events';
import { GROUND_Y, STAGE_W } from '../core/units';
import { Lab } from '../sim/lab';
import { mainBody } from '../equipment/base';
import { surfacePoint } from '../equipment/surfaces';
import { parseScene, SCENE_VERSION, type SceneInput, type SceneJSON } from './schema';

/** Top of the usable stage (below the caption card). */
export const TOP = 150;
const W = STAGE_W;
const MID = (TOP + GROUND_Y) / 2;

export interface PresetDef {
  id: string;
  icon: string;
  name: string;
  short?: string;
  /** Extra phrases the command parser accepts. */
  aliases: string[];
  caption: string;
  world?: Partial<SceneJSON['world']>;
  tools?: Partial<SceneJSON['tools']>;
  /** Run after loading (e.g. turn the microphone on). Command text, run through the parser. */
  after?: string[];
  build(lab: Lab): void;
}

/** The 10 prototype experiments (spec: T022), rebuilt as scene builders → SceneJSON. */
export const PRESETS: PresetDef[] = [
  {
    id: 'freefall',
    icon: '⬇️',
    name: 'Free fall',
    aliases: ['free fall', 'freefall', 'falling'],
    caption: 'Does a heavier box fall faster? 1 kg vs 10 kg. Press ▶ Release (Space)',
    build(lab) {
      lab.add('box', { x: W * 0.38, y: TOP + 30 }, { mass: 1, frozen: true, name: '1 kg box' });
      lab.add(
        'box',
        { x: W * 0.62, y: TOP + 30 },
        { mass: 10, size: 1.4, color: '#ff8a5c', frozen: true, name: '10 kg box' },
      );
    },
  },
  {
    id: 'feather',
    icon: '🪶',
    name: 'Feather vs ball',
    short: 'Feather',
    aliases: ['feather vs', 'air resistance demo', 'vacuum demo'],
    caption: 'With air the feather drifts. Turn 💨 Air off for a vacuum. Press ▶ Release',
    world: { air: true },
    build(lab) {
      lab.add('feather', { x: W * 0.38, y: TOP + 30 }, { frozen: true });
      lab.add('bowling', { x: W * 0.62, y: TOP + 30 }, { frozen: true });
    },
  },
  {
    id: 'bounce',
    icon: '⚽',
    name: 'Bouncing ball',
    short: 'Bounce',
    aliases: ['bounce', 'bouncing'],
    caption: 'Energy swaps between PE and KE. Tap the ball, change bounciness. Press ▶ Release',
    build(lab) {
      lab.add('ball', { x: W * 0.5, y: TOP + 20 }, { frozen: true, bounce: 0.9 });
    },
  },
  {
    id: 'ramp',
    icon: '📐',
    name: 'Inclined plane',
    short: 'Ramp',
    aliases: ['inclined plane', 'incline experiment', 'ramp experiment'],
    caption: 'Steeper ramp, bigger acceleration: a = g(sinθ − μcosθ). Press ▶ Release',
    build(lab) {
      const r = lab.add('ramp', { x: W * 0.5, y: MID + 60 }, { angle: 25 });
      const b = mainBody(r)!;
      const p = surfacePoint(r, 0.15, 33);
      lab.add('box', p, { mass: 2, frozen: true, angle: b.angle });
    },
  },
  {
    id: 'pendulum',
    icon: '🕰️',
    name: 'Pendulum',
    aliases: ['pendulum experiment', 'pendulums', 'two pendulums'],
    caption: 'Shorter string swings faster. Mass doesn’t matter: T = 2π√(L/g)',
    build(lab) {
      const L1 = Math.min(4.8, ((GROUND_Y - TOP) * 0.75) / 100);
      lab.add('pendulum', { x: W * 0.36, y: TOP }, { length: L1, angle: 28.6 });
      lab.add('pendulum', { x: W * 0.64, y: TOP }, { length: L1 / 2, angle: 28.6 });
    },
  },
  {
    id: 'momentum',
    icon: '💥',
    name: 'Collision',
    aliases: ['collision', 'momentum', 'crash'],
    caption: 'Elastic collision: total momentum Σp stays the same. Press ▶ Release',
    tools: { momentum: true },
    build(lab) {
      const common = { frozen: true, mu: 0, bounce: 1 };
      lab.add(
        'box',
        { x: W * 0.22, y: GROUND_Y - 33 },
        { ...common, mass: 1, v: { x: 5.4, y: 0 }, name: 'Cart A' },
      );
      lab.add(
        'box',
        { x: W * 0.62, y: GROUND_Y - 46 },
        { ...common, mass: 3, size: 1.4, color: '#ff8a5c', name: 'Cart B' },
      );
    },
  },
  {
    id: 'spring',
    icon: '🌀',
    name: 'Spring',
    aliases: ['hooke', 'springs', 'spring experiment'],
    caption: 'Hooke’s law F = −kx. A heavier mass bounces slower: T = 2π√(m/k)',
    build(lab) {
      lab.add('spring', { x: W * 0.38, y: TOP }, { k: 20, mass: 1 });
      lab.add('spring', { x: W * 0.62, y: TOP }, { k: 20, mass: 3 });
    },
  },
  {
    id: 'moon',
    icon: '🌙',
    name: 'Moon gravity',
    short: 'Moon',
    aliases: ['moon gravity', 'on the moon', 'moon demo'],
    caption: 'Moon gravity is 1/6 of Earth’s. Grab the ball and throw it!',
    world: { g: 1.62, gName: 'Moon' },
    build(lab) {
      lab.add('ball', { x: W * 0.5, y: MID }, { frozen: true, hover: true });
    },
  },
  {
    id: 'sound',
    icon: '🔊',
    name: 'Sound waves',
    short: 'Sound',
    aliases: ['sound demo', 'sound experiment'],
    caption: 'Talk, sing or clap. Louder = stronger waves · higher pitch = waves closer together',
    after: ['sound on'],
    build() {},
  },
  {
    id: 'circuit',
    icon: '💡',
    name: 'Simple circuit',
    short: 'Circuit',
    aliases: ['ohm', 'circuit experiment', 'simple circuit'],
    caption: 'Ohm’s law: I = V / R. (Live circuits arrive with the circuit kit; placeholders for now.)',
    build(lab) {
      // Placeholder until the circuit solver lands (T104): labelled blocks in the circuit layout.
      lab.add(
        'custom',
        { x: W * 0.4, y: MID },
        { name: 'Battery 6 V', frozen: true, hover: true, color: '#ffcf5a' },
      );
      lab.add(
        'custom',
        { x: W * 0.6, y: MID },
        { name: 'Bulb 12 Ω', frozen: true, hover: true, color: '#fff3a0' },
      );
    },
  },
];

export const presetById = (id: string): PresetDef | undefined => PRESETS.find((p) => p.id === id);

/** Build a preset into SceneJSON using a headless lab (deterministic ids). */
export function presetScene(id: string): SceneJSON {
  const p = presetById(id);
  if (!p) throw new Error(`unknown preset ${id}`);
  let n = 0;
  const lab = new Lab({ bus: new EventBus(), ids: (pre = 'id') => `${id}-${pre}${++n}` });
  p.build(lab);
  const scene: SceneInput = {
    version: SCENE_VERSION,
    id: `preset-${id}`,
    title: p.name,
    world: { g: 9.81, gName: 'Earth', air: false, timeScale: 1, ...p.world },
    things: lab.serializeThings(),
    caption: { title: `${p.icon} ${p.name}`, text: p.caption },
    tools: { ...p.tools },
  };
  return parseScene(scene);
}
