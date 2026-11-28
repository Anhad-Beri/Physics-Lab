import { describe, it, expect } from 'vitest';
import '../../src/equipment';
import { parse, type Command, type ParseCtx } from '../../src/commands/parser';

const ctx: ParseCtx = {
  presets: [
    { id: 'freefall', names: ['free fall', 'freefall', 'falling'] },
    { id: 'pendulum', names: ['pendulum experiment', 'pendulums demo'] },
    { id: 'momentum', names: ['collision', 'momentum demo', 'crash'] },
    { id: 'feather', names: ['feather vs ball', 'vacuum demo'] },
  ],
};
const one = (s: string): Command => {
  const r = parse(s, ctx);
  expect(r.length, `"${s}" → ${JSON.stringify(r)}`).toBe(1);
  return r[0];
};

type Case = [string, Partial<Command> & { kind: Command['kind'] }, Record<string, unknown>?];

const CASES: Case[] = [
  // Adding equipment
  ['ball', { kind: 'add', type: 'ball', count: 1 } as never],
  ['add a ball', { kind: 'add', type: 'ball', count: 1 } as never],
  ['Add 3 balls', { kind: 'add', type: 'ball', count: 3 } as never],
  ['spawn five boxes', { kind: 'add', type: 'box', count: 5 } as never],
  ['add a 5 kg box', { kind: 'add', type: 'box', count: 1 } as never, { mass: 5 }],
  ['add a 500 g ball', { kind: 'add', type: 'ball', count: 1 } as never, { mass: 0.5 }],
  ['add 2 10kg blocks', { kind: 'add', type: 'box', count: 2 } as never, { mass: 10 }],
  ['give me a bowling ball', { kind: 'add', type: 'bowling' } as never],
  ['add a cannonball', { kind: 'add', type: 'bowling' } as never],
  ['a heavy ball', { kind: 'add', type: 'bowling' } as never],
  ['tennis ball', { kind: 'add', type: 'tennisball' } as never],
  ['add a basketball', { kind: 'add', type: 'basketball' } as never],
  ['add a feather', { kind: 'add', type: 'feather' } as never],
  ['add an apple', { kind: 'add', type: 'apple' } as never],
  ['add a rock', { kind: 'add', type: 'rock' } as never],
  ['add a stone', { kind: 'add', type: 'rock' } as never],
  ['add 4 bricks', { kind: 'add', type: 'brick', count: 4 } as never],
  ['add an egg', { kind: 'add', type: 'egg' } as never],
  ['add a balloon', { kind: 'add', type: 'balloon' } as never],
  ['add a ramp', { kind: 'add', type: 'ramp' } as never],
  ['add a 30° ramp', { kind: 'add', type: 'ramp' } as never, { angle: 30 }],
  ['incline at 45 degrees', { kind: 'add', type: 'ramp' } as never, { angle: 45 }],
  ['add an inclined plane', { kind: 'add', type: 'ramp' } as never],
  ['add a ramp with friction 0.2', { kind: 'add', type: 'ramp' } as never, { mu: 0.2 }],
  ['add a wall', { kind: 'add', type: 'wall' } as never],
  ['add a platform', { kind: 'add', type: 'platform' } as never],
  ['add a shelf', { kind: 'add', type: 'platform' } as never],
  ['add a pendulum', { kind: 'add', type: 'pendulum' } as never],
  ['add a 2 m pendulum', { kind: 'add', type: 'pendulum' } as never, { length: 2 }],
  ['pendulum 150 cm', { kind: 'add', type: 'pendulum' } as never, { length: 1.5 }],
  ['add two pendulums', { kind: 'add', type: 'pendulum', count: 2 } as never],
  ['add a spring', { kind: 'add', type: 'spring' } as never],
  ['add a spring 50 N/m', { kind: 'add', type: 'spring' } as never, { k: 50 }],
  ['add a 2 kg mass on a spring', { kind: 'add', type: 'spring' } as never, { mass: 2 }],
  ['add a big ball', { kind: 'add', type: 'ball' } as never, { size: 1.6 }],
  ['add a tiny box', { kind: 'add', type: 'box' } as never, { size: 0.4 }],
  ['add an ice block', { kind: 'add', type: 'box' } as never, { material: 'ice' }],
  ['add a steel ball', { kind: 'add', type: 'ball' } as never, { material: 'steel' }],
  ['add a ball at 5 m/s', { kind: 'add', type: 'ball' } as never, { speed: 5 }],
  ['add 50 balls', { kind: 'add', type: 'ball', count: 20 } as never],
  ['add a couple of boxes', { kind: 'add', type: 'box', count: 2 } as never],
  ['please add a ball', { kind: 'add', type: 'ball' } as never],
  ['add a football', { kind: 'add', type: 'ball' } as never],
  // Custom blocks
  ['add a car', { kind: 'custom', name: 'car' } as never],
  ['add a 1200 kg car', { kind: 'custom', name: 'car' } as never, { mass: 1200 }],
  ['add a fridge', { kind: 'custom', name: 'fridge' } as never],
  // Gravity
  ['gravity moon', { kind: 'gravity', name: 'Moon', g: 1.62 } as never],
  ['set gravity to mars', { kind: 'gravity', name: 'Mars', g: 3.71 } as never],
  ['gravity 3.7', { kind: 'gravity', name: 'Custom', g: 3.7 } as never],
  ['gravity jupiter', { kind: 'gravity', name: 'Jupiter' } as never],
  ['zero gravity', { kind: 'gravity', g: 0 } as never],
  ['no gravity', { kind: 'gravity', g: 0 } as never],
  ['moon', { kind: 'gravity', name: 'Moon' } as never],
  ['gravity earth', { kind: 'gravity', name: 'Earth', g: 9.81 } as never],
  ['gravity banana', { kind: 'help', topic: 'gravity' } as never],
  // Toggles
  ['air on', { kind: 'toggle', what: 'air', on: true } as never],
  ['air resistance off', { kind: 'toggle', what: 'air', on: false } as never],
  ['vacuum', { kind: 'toggle', what: 'air', on: false } as never],
  ['vectors on', { kind: 'toggle', what: 'vectors', on: true } as never],
  ['hide vectors', { kind: 'toggle', what: 'vectors', on: false } as never],
  ['forces on', { kind: 'toggle', what: 'forces', on: true } as never],
  ['show free body diagram', { kind: 'toggle', what: 'forces', on: true } as never],
  ['trails on', { kind: 'toggle', what: 'trails', on: true } as never],
  ['trails off', { kind: 'toggle', what: 'trails', on: false } as never],
  ['strobe on', { kind: 'toggle', what: 'strobe', on: true } as never],
  ['caption off', { kind: 'toggle', what: 'caption', on: false } as never],
  ['grid on', { kind: 'toggle', what: 'grid', on: true } as never],
  ['show energy bars', { kind: 'toggle', what: 'energy', on: true } as never],
  ['toggle trails', { kind: 'toggle', what: 'trails', on: 'toggle' } as never],
  // Graphs
  ['graph velocity', { kind: 'graph', graph: 'velocity' } as never],
  ['plot position', { kind: 'graph', graph: 'position' } as never],
  ['show energy graph', { kind: 'graph', graph: 'energy' } as never],
  ['graph speed', { kind: 'graph', graph: 'velocity' } as never],
  ['graph', { kind: 'graph', graph: 'position' } as never],
  // Time
  ['slow motion', { kind: 'slowmo', scale: 0.25 } as never],
  ['slow motion 0.5', { kind: 'slowmo', scale: 0.5 } as never],
  ['slowmo 0.1x', { kind: 'slowmo', scale: 0.1 } as never],
  ['slow motion half', { kind: 'slowmo', scale: 0.5 } as never],
  ['slow motion off', { kind: 'slowmo', scale: 1 } as never],
  ['normal speed', { kind: 'slowmo', scale: 1 } as never],
  ['pause', { kind: 'action', name: 'pause' } as never],
  ['resume', { kind: 'action', name: 'resume' } as never],
  ['replay', { kind: 'action', name: 'replay' } as never],
  ['next', { kind: 'action', name: 'next' } as never],
  ['previous', { kind: 'action', name: 'previous' } as never],
  ['go back', { kind: 'action', name: 'previous' } as never],
  ['undo', { kind: 'action', name: 'undo' } as never],
  ['redo', { kind: 'action', name: 'redo' } as never],
  ['release', { kind: 'action', name: 'release' } as never],
  ['let go', { kind: 'action', name: 'release' } as never],
  ['drop', { kind: 'action', name: 'release' } as never],
  ['clear', { kind: 'action', name: 'clear' } as never],
  ['clear the scene', { kind: 'action', name: 'clear' } as never],
  ['reset', { kind: 'action', name: 'reset' } as never],
  ['record', { kind: 'action', name: 'record' } as never],
  ['start recording', { kind: 'action', name: 'record' } as never],
  ['stop', { kind: 'action', name: 'stop' } as never],
  ['stop recording', { kind: 'action', name: 'stop' } as never],
  ['delete', { kind: 'action', name: 'delete' } as never],
  ['help', { kind: 'help', topic: 'commands' } as never],
  // Styling
  ['chalk yellow', { kind: 'chalk', name: 'yellow' } as never],
  ['pink chalk', { kind: 'chalk', name: 'pink' } as never],
  ['material ice', { kind: 'material', material: 'ice' } as never],
  ['make it rubber', { kind: 'material', material: 'rubber' } as never],
  ['layout board', { kind: 'layout', name: 'board' } as never],
  ['side layout', { kind: 'layout', name: 'side' } as never],
  ['theme chalkboard', { kind: 'theme', name: 'chalkboard' } as never],
  ['theme blackboard', { kind: 'theme', name: 'chalkboard' } as never],
  ['whiteboard theme', { kind: 'theme', name: 'whiteboard' } as never],
  // Setting selection properties
  ['mass 5 kg', { kind: 'set', key: 'mass', value: 5 } as never],
  ['set mass to 250 g', { kind: 'set', key: 'mass', value: 0.25 } as never],
  ['angle 30', { kind: 'set', key: 'angle', value: 30 } as never],
  ['spring constant 40', { kind: 'set', key: 'k', value: 40 } as never],
  ['friction 0.3', { kind: 'set', key: 'mu', value: 0.3 } as never],
  // Presets
  ['free fall', { kind: 'preset', id: 'freefall' } as never],
  ['pendulum experiment', { kind: 'preset', id: 'pendulum' } as never],
  ['collision', { kind: 'preset', id: 'momentum' } as never],
  ['feather vs ball', { kind: 'preset', id: 'feather' } as never],
  // Unknown
  ['why is the sky blue on a tuesday afternoon', { kind: 'unknown' } as never],
];

describe('parse() phrases (spec 05 §10)', () => {
  it('has at least 60 phrases', () => expect(CASES.length).toBeGreaterThanOrEqual(60));
  for (const [text, want, params] of CASES) {
    it(`"${text}"`, () => {
      const c = one(text);
      expect(c).toMatchObject(want);
      if (params) expect((c as { params: Record<string, unknown> }).params).toMatchObject(params);
    });
  }
});

describe('parse() clauses and ask', () => {
  it('splits "and" when every part parses', () => {
    const r = parse('add a ball and a box', ctx);
    expect(r.map((c) => (c as { type: string }).type)).toEqual(['ball', 'box']);
  });
  it('splits commas and then', () => {
    const r = parse('gravity moon, add 2 balls then slow motion', ctx);
    expect(r.map((c) => c.kind)).toEqual(['gravity', 'add', 'slowmo']);
  });
  it('keeps "and" inside one item when a part would be unknown', () => {
    const r = parse('add salt and pepper shaker', ctx);
    expect(r.length).toBe(1);
  });
  it('ask Q | A | *B', () => {
    expect(one('ask Which falls faster? | heavy | light | *same')).toEqual({
      kind: 'ask',
      question: 'Which falls faster?',
      options: ['heavy', 'light', 'same'],
      correct: [2],
    });
  });
  it('empty text → no commands', () => expect(parse('   ')).toEqual([]));
});
