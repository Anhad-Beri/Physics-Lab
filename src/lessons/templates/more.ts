import { DEFAULTS } from '../../circuit/board';
import type { ElementKind } from '../../circuit/model';
import { card, release, show, tool, TOP, W, type TemplateDef } from './build';

type GP = { x: number; y: number };
/** Circuit parts with ids and the default values (V, R, Pmax, closed). */
function parts(list: [ElementKind, GP, GP, Record<string, unknown>?][]): { parts: unknown[]; next: number } {
  return {
    parts: list.map(([kind, a, b, extra], i) => ({
      id: `p${i + 1}`,
      kind,
      a,
      b,
      ...DEFAULTS[kind],
      ...extra,
    })),
    next: list.length + 1,
  };
}
const P = (x: number, y: number): GP => ({ x, y });

const deg = (d: number) => (d * Math.PI) / 180;

/** Templates 6–10 (spec 05 §8): orbits, SHM, waves, optics, circuits. */
export const MORE: TemplateDef[] = [
  {
    id: 'orbits',
    icon: '🪐',
    title: 'Circular motion and orbits',
    summary: 'Circular, elliptical and escape orbits; a pendulum as circular motion.',
    tags: ['circular motion', 'gravity', 'orbits'],
    scenes: [
      {
        id: 'or-orbits',
        title: 'Orbits',
        caption: { title: '🪐 Orbits', text: 'Too slow: falls in. Just right: circle. Too fast: escapes' },
        notes:
          'The planet pulls every satellite towards its centre, and that pull is the centripetal force. A satellite launched sideways at exactly the circular speed keeps falling around the planet without getting closer. A little faster gives an ellipse, and faster than the escape speed it never comes back. Reveal the satellites one at a time and ask students to predict each path first. You can also drag from empty space to launch your own.',
        world: { g: 0, gName: 'Space' },
        build(lab) {
          const planet = lab.add('orbit', { x: W * 0.5, y: 450 }, {});
          const sat = (y: number, v: number, name: string, color: string) =>
            lab.add(
              'ball',
              { x: W * 0.5, y },
              { frozen: true, size: 0.5, mass: 0.1, material: 'steel', color, v: { x: v, y: 0 }, name },
            );
          const circle = sat(150, 2, 'Circular (2 m/s at 3 m)', '#7cf0c5');
          const ellipse = sat(250, 2.9, 'Elliptical (2.9 m/s at 2 m)', '#ffcf5a');
          const escape = sat(300, 4.6, 'Escape (4.6 m/s at 1.5 m)', '#ff8a5c');
          return { planet, circle, ellipse, escape };
        },
        tools: () => ({ trails: true, vectors: true }),
        steps: ({ circle, ellipse, escape }) => [
          { label: 'Predict', actions: [card('or-c1')] },
          { label: 'Circular', actions: [show(circle), release(circle)] },
          { label: 'Elliptical', actions: [show(ellipse), release(ellipse)] },
          {
            label: 'Escape',
            notes:
              'v_esc = √2 × v_circ: at 1.5 m that is 4 m/s, and this one goes 4.6 m/s, so it never comes back.',
            actions: [show(escape), release(escape)],
          },
        ],
        cards: [
          {
            id: 'or-c1',
            question: 'What keeps a satellite moving in a circle?',
            options: ['Its engine', 'Gravity pulling it to the centre', 'Nothing: it just carries on'],
            answer: 1,
          },
        ],
      },
      {
        id: 'or-pendulum',
        title: 'Pendulum as circular motion',
        caption: {
          title: '🕰️ A swing is part of a circle',
          text: 'Net force points towards the pivot at the bottom',
        },
        notes:
          'The bob moves along an arc of a circle centred on the pivot. At the bottom the string pulls up harder than gravity pulls down, and the difference is the centripetal force mv²/r. Turn on force vectors to see the tension grow as the bob speeds up. Ask students why the string is most likely to snap at the bottom of the swing. That is where the tension is largest.',
        build(lab) {
          const pend = lab.add('pendulum', { x: W * 0.5, y: TOP }, { length: 4, angle: 60 });
          return { pend };
        },
        tools: () => ({ vectors: true }),
        steps: () => [
          { label: 'Predict', actions: [card('or-c2')] },
          { label: 'Forces', actions: [tool({ fbd: true, netForce: true })] },
        ],
        cards: [
          {
            id: 'or-c2',
            question: 'Where is the string tension largest?',
            options: ['At the top of the swing', 'At the bottom', 'It is the same everywhere'],
            answer: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'shm',
    icon: '〰️',
    title: 'Simple harmonic motion',
    summary: 'Pendulum and spring periods: what changes T and what does not.',
    tags: ['oscillations', 'shm'],
    scenes: [
      {
        id: 'shm-pendulum',
        title: 'Pendulum period',
        caption: { title: '🕰️ T = 2π√(L/g)', text: 'Four times the length, twice the period' },
        notes:
          'These two pendulums have lengths of 1 m and 4 m. The period depends on the square root of length, so the long one takes twice as long per swing. Mass does not appear in the formula, so try changing the bob mass in the panel and watch the period stay the same. The angle graphs make the period easy to read. Ask students to time ten swings with the stopwatch for a more accurate value.',
        build(lab) {
          const short = lab.add('pendulum', { x: W * 0.3, y: TOP }, { length: 1, angle: 20 });
          const long = lab.add('pendulum', { x: W * 0.62, y: TOP - 60 }, { length: 4, angle: 15 });
          return { short, long };
        },
        tools: ({ short, long }) => ({
          graphs: [
            { id: 'shm-g1', thingId: short.id, kind: 'theta', pinned: true },
            { id: 'shm-g2', thingId: long.id, kind: 'theta', pinned: true },
          ],
        }),
        steps: () => [{ label: 'Predict', actions: [card('shm-c1')] }],
        cards: [
          {
            id: 'shm-c1',
            question: 'The 4 m pendulum is four times longer. Its period is…',
            options: ['the same', 'twice as long', 'four times as long'],
            answer: 1,
          },
        ],
      },
      {
        id: 'shm-spring',
        title: 'Spring period',
        caption: { title: '🌀 T = 2π√(m/k)', text: 'Heavier mass, slower bounce. Stiffer spring, faster' },
        notes:
          'Both springs have k = 20 N/m, but the masses are 1 kg and 4 kg. Unlike the pendulum, the spring’s period does depend on mass: four times the mass gives twice the period. Changing k does the opposite: a stiffer spring bounces faster. Use the position graphs to compare periods. Ask students how they could make the 4 kg spring match the 1 kg one, which needs k four times larger.',
        build(lab) {
          const light = lab.add(
            'spring',
            { x: W * 0.35, y: TOP },
            { k: 20, mass: 1, stretch: 0.7, name: '1 kg on 20 N/m' },
          );
          const heavy = lab.add(
            'spring',
            { x: W * 0.65, y: TOP },
            { k: 20, mass: 4, stretch: 2.2, name: '4 kg on 20 N/m' },
          );
          return { light, heavy };
        },
        tools: ({ light, heavy }) => ({
          graphs: [
            { id: 'shm-g3', thingId: light.id, kind: 'y', pinned: true },
            { id: 'shm-g4', thingId: heavy.id, kind: 'y', pinned: true },
          ],
        }),
        steps: () => [{ label: 'Predict', actions: [card('shm-c2')] }],
        cards: [
          {
            id: 'shm-c2',
            question: 'Which spring bounces up and down faster?',
            options: ['The 1 kg one', 'The 4 kg one', 'Both the same'],
            answer: 0,
          },
        ],
      },
    ],
  },
  {
    id: 'waves',
    icon: '🌊',
    title: 'Waves and sound',
    summary: 'Standing waves, interference in a ripple tank, Doppler and sound rings.',
    tags: ['waves', 'sound'],
    scenes: [
      {
        id: 'wa-string',
        title: 'Standing waves',
        caption: { title: '🎸 Standing waves', text: 'Resonance when f = n·v / 2L' },
        notes:
          'The driver shakes one end of the string and the far end is fixed. Most frequencies give a messy small wave, but at the harmonics the string resonates with big, still loops. With a 6 m string and wave speed 6 m/s the harmonics are 0.5, 1.0, 1.5 Hz and so on. Start off resonance, then press Next harmonic and point out the nodes that do not move. Count the loops: the nth harmonic has n of them.',
        build(lab) {
          const string = lab.add('string', { x: W * 0.5, y: 450 }, { L: 6, v: 6, f: 0.8, A: 2 });
          return { string };
        },
        steps: () => [{ label: 'Predict', actions: [card('wa-c1')] }],
        cards: [
          {
            id: 'wa-c1',
            question: 'The first harmonic is 0.5 Hz. What is the third harmonic?',
            options: ['1.0 Hz', '1.5 Hz', '3.0 Hz'],
            answer: 1,
          },
        ],
      },
      {
        id: 'wa-ripple',
        title: 'Interference',
        caption: {
          title: '〰️ Two-source interference',
          text: 'Crest + crest = big wave. Crest + trough = calm',
        },
        notes:
          'Two point sources make circular ripples at the same frequency. Where crests meet crests the water moves a lot: that is constructive interference. Where a crest meets a trough they cancel and the water stays calm, which is destructive interference. Point out the calm lines fanning out from between the sources. Raising the frequency makes the pattern finer because the wavelength gets shorter.',
        build(lab) {
          const tank = lab.add('waveTank', { x: W * 0.5, y: 450 }, { template: 'two', f: 1.2 });
          return { tank };
        },
        steps: () => [{ label: 'Predict', actions: [card('wa-c2')] }],
        cards: [
          {
            id: 'wa-c2',
            question: 'What happens where a crest from one source meets a trough from the other?',
            options: ['A bigger wave', 'The water stays calm', 'The wave changes colour'],
            answer: 1,
          },
        ],
      },
      {
        id: 'wa-doppler',
        title: 'Doppler effect',
        caption: {
          title: '🚑 Doppler effect',
          text: 'Ahead: waves bunch up (higher pitch). Behind: stretched',
        },
        notes:
          'The source moves at half the wave speed and sends out a wavefront every period. In front of it the fronts bunch up, so an observer ahead hears a higher frequency. Behind, the fronts spread out and the frequency drops. The readout gives both values from f′ = f·v/(v ∓ v_s). Raise the speed past 1× the wave speed to show a shock cone, which is how a sonic boom forms.',
        build(lab) {
          const dop = lab.add('doppler', { x: W * 0.5, y: 450 }, { mach: 0.5, f: 2, v: 2 });
          return { dop };
        },
        steps: () => [{ label: 'Predict', actions: [card('wa-c3')] }],
        cards: [
          {
            id: 'wa-c3',
            question: 'An ambulance drives towards you. The siren sounds…',
            options: ['higher than normal', 'lower than normal', 'the same'],
            answer: 0,
          },
        ],
      },
      {
        id: 'wa-sound',
        title: 'Sound rings',
        caption: { title: '🔊 Sound', text: 'Higher pitch, rings closer together' },
        notes:
          'The speaker draws sound as rings spreading out at the speed of sound. Raise the frequency in the panel and the rings get closer together because the wavelength is shorter. Turn on Audible to hear the tone, keeping the volume low. You can also type "sound on" to make rings from your own voice: try speaking low and then high. Ask students to describe how wavelength and frequency are linked.',
        build(lab) {
          const speaker = lab.add('speaker', { x: W * 0.3, y: 450 }, { f: 440 });
          return { speaker };
        },
        steps: () => [{ label: 'Predict', actions: [card('wa-c4')] }],
        cards: [
          {
            id: 'wa-c4',
            question: 'If the pitch goes up, the rings get…',
            options: ['further apart', 'closer together', 'bigger'],
            answer: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'optics',
    icon: '🔦',
    title: 'Light and optics',
    summary: 'Reflection, a convex lens image, prism dispersion and total internal reflection.',
    tags: ['light', 'optics'],
    scenes: [
      {
        id: 'op-reflect',
        title: 'Reflection',
        caption: { title: '🪞 Law of reflection', text: 'Angle of incidence = angle of reflection' },
        notes:
          'A ray box shines onto a flat mirror. The angle between the ray and the normal is the same on the way in and on the way out. Rotate the ray box with two hands or in the panel and watch the reflected ray follow. Ask students to predict where the ray will go before you rotate it. A protractor from the Measure menu lets them check the angles.',
        build(lab) {
          const mirror = lab.add('mirror', { x: W * 0.55, y: 620 }, {});
          const box = lab.add('rayBox', { x: W * 0.55 - 400, y: 320 }, { angle: deg(36.87), count: 1 });
          return { mirror, box };
        },
        steps: () => [{ label: 'Predict', actions: [card('op-c1')] }],
        cards: [
          {
            id: 'op-c1',
            question: 'A ray hits a mirror 40° from the normal. It reflects at…',
            options: ['20°', '40°', '80°', '90°'],
            answer: 1,
          },
        ],
      },
      {
        id: 'op-lens',
        title: 'Convex lens images',
        caption: { title: '🔍 Convex lens', text: '1/f = 1/dₒ + 1/dᵢ' },
        notes:
          'The lens has a focal length of 1.5 m and the object arrow is 3 m away, which is twice the focal length. The image forms 3 m on the other side, upside down and the same size. Drag the arrow closer and watch the image move further away and grow. Inside the focal length the image becomes virtual and upright, which is how a magnifying glass works. Ask students to predict the image position with the lens formula first.',
        build(lab) {
          const lens = lab.add('lens', { x: 800, y: 450 }, { f: 1.5 });
          const arrow = lab.add('objectArrow', { x: 500, y: 450 }, { h: 80 });
          return { lens, arrow };
        },
        steps: () => [{ label: 'Predict', actions: [card('op-c2')] }],
        cards: [
          {
            id: 'op-c2',
            question: 'An object is 3 m from a lens with f = 1.5 m. Where is the image?',
            options: ['1.5 m away', '3 m away', '6 m away', 'There is no image'],
            answer: 1,
          },
        ],
      },
      {
        id: 'op-prism',
        title: 'Prism dispersion',
        caption: { title: '🌈 Dispersion', text: 'Violet bends more than red' },
        notes:
          'White light is a mix of colours. Glass has a slightly higher refractive index for violet than for red, so violet bends more as it enters and leaves the prism. The colours spread out into a spectrum, which is how a rainbow forms in raindrops. Rotate the ray box to change the angle of entry and see the spread change. Ask students which colour bends least.',
        build(lab) {
          const prism = lab.add('prism', { x: 800, y: 450 }, { side: 300 });
          const box = lab.add('rayBox', { x: 480, y: 450 }, { angle: 0, count: 1, colour: 'white' });
          return { prism, box };
        },
        steps: () => [{ label: 'Predict', actions: [card('op-c3')] }],
        cards: [
          {
            id: 'op-c3',
            question: 'Which colour bends the most in a prism?',
            options: ['Red', 'Green', 'Violet'],
            answer: 2,
          },
        ],
      },
      {
        id: 'op-tir',
        title: 'Total internal reflection',
        caption: {
          title: '💎 Total internal reflection',
          text: 'Past the critical angle (42° for glass), no light escapes',
        },
        notes:
          'The ray enters the glass straight on, so it does not bend, and then meets the bottom face at 60°. That is more than the critical angle for glass of about 42°, so all the light reflects back inside. This is total internal reflection, the effect that keeps light inside optical fibres. Rotate the ray box so the ray meets the bottom face at a smaller angle and some light escapes. Ask students what condition must be true for TIR: light going from glass to air, past the critical angle.',
        build(lab) {
          // Ray box aimed at 30° below horizontal hits the prism's left face at a right angle.
          const prism = lab.add('prism', { x: 900, y: 450 }, { side: 300 });
          const box = lab.add('rayBox', { x: 571, y: 347 }, { angle: deg(30), count: 1, colour: 'white' });
          return { prism, box };
        },
        steps: () => [{ label: 'Predict', actions: [card('op-c4')] }],
        cards: [
          {
            id: 'op-c4',
            question: 'Light meets a glass–air surface at 60°. The critical angle is 42°. What happens?',
            options: ['It all passes out', 'It all reflects back inside', 'Half and half'],
            answer: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'circuits',
    icon: '💡',
    title: 'Circuits',
    summary: "Ohm's law with meters, series vs parallel bulbs, and a short circuit.",
    tags: ['electricity', 'circuits'],
    scenes: [
      {
        id: 'ci-ohm',
        title: "Ohm's law",
        caption: { title: '🔋 Ohm’s law', text: 'I = V / R. Double V, double I' },
        notes:
          'A 6 V battery drives current through a 10 Ω resistor, so the ammeter should read 0.6 A. The voltmeter across the resistor reads the full 6 V. Change the battery voltage and the resistance in the panel and ask students to predict the new current before they look. Ammeters go in series and have almost no resistance, while voltmeters go in parallel and have a huge resistance. Tap a meter to see its readings in the panel.',
        build(lab) {
          const board = lab.add(
            'circuit',
            { x: W * 0.5, y: 450 },
            {
              ...parts([
                ['battery', P(2, 2), P(2, 4)],
                ['wire', P(2, 2), P(5, 2)],
                ['ammeter', P(5, 2), P(7, 2)],
                ['wire', P(7, 2), P(9, 2)],
                ['resistor', P(9, 2), P(9, 4)],
                ['wire', P(9, 2), P(11, 2)],
                ['voltmeter', P(11, 2), P(11, 4)],
                ['wire', P(9, 4), P(11, 4)],
                ['wire', P(9, 4), P(9, 5)],
                ['wire', P(9, 5), P(2, 5)],
                ['wire', P(2, 5), P(2, 4)],
              ]),
            },
          );
          return { board };
        },
        steps: () => [{ label: 'Predict', actions: [card('ci-c1')] }],
        cards: [
          {
            id: 'ci-c1',
            question: '6 V across a 10 Ω resistor gives a current of…',
            options: ['0.6 A', '6 A', '60 A', '1.67 A'],
            answer: 0,
          },
        ],
      },
      {
        id: 'ci-series',
        title: 'Series vs parallel',
        caption: {
          title: '💡 Series vs parallel',
          text: 'Same bulbs, same battery: which pair glows brighter?',
        },
        notes:
          'Both boards use a 6 V battery and two identical 12 Ω bulbs. In series the bulbs share the voltage, so each gets 3 V and glows dimly. In parallel each bulb gets the full 6 V, so each glows four times as brightly and the battery supplies more current. Ask students to predict which pair is brighter before revealing the parallel board. Then tap a bulb to read its current and power.',
        build(lab) {
          const series = lab.add(
            'circuit',
            { x: 0, y: 0 },
            {
              origin: { x: 120, y: 300 },
              ...parts([
                ['battery', P(2, 2), P(2, 4)],
                ['wire', P(2, 2), P(4, 2)],
                ['bulb', P(4, 2), P(6, 2)],
                ['wire', P(6, 2), P(7, 2)],
                ['bulb', P(7, 2), P(9, 2)],
                ['wire', P(9, 2), P(9, 5)],
                ['wire', P(9, 5), P(2, 5)],
                ['wire', P(2, 5), P(2, 4)],
              ]),
            },
          );
          series.name = 'Series';
          const parallel = lab.add(
            'circuit',
            { x: 0, y: 0 },
            {
              origin: { x: 900, y: 300 },
              ...parts([
                ['battery', P(2, 2), P(2, 4)],
                ['wire', P(2, 2), P(6, 2)],
                ['bulb', P(6, 2), P(6, 4)],
                ['wire', P(6, 2), P(9, 2)],
                ['bulb', P(9, 2), P(9, 4)],
                ['wire', P(9, 4), P(6, 4)],
                ['wire', P(6, 4), P(6, 5)],
                ['wire', P(6, 5), P(2, 5)],
                ['wire', P(2, 5), P(2, 4)],
              ]),
            },
          );
          parallel.name = 'Parallel';
          return { series, parallel };
        },
        steps: ({ parallel }) => [
          { label: 'Predict', actions: [card('ci-c2')] },
          { label: 'Parallel', actions: [show(parallel)] },
        ],
        cards: [
          {
            id: 'ci-c2',
            question: 'Two identical bulbs on the same battery. Which way are they brighter?',
            options: ['In series', 'In parallel', 'The same either way'],
            answer: 1,
          },
        ],
      },
      {
        id: 'ci-short',
        title: 'Short circuit',
        caption: { title: '⚠️ Short circuit', text: 'Close the switch: current takes the easy path' },
        notes:
          'The bulb is lit, and the open switch is a wire waiting to connect straight across the battery. Tap the switch to close it. Current takes the path with almost no resistance, so the bulb goes out and a huge current flows through the battery. LiveLab shows the short-circuit warning, and in real life the wires would get dangerously hot. This is why circuits have fuses and why we never connect a wire across a battery.',
        build(lab) {
          const board = lab.add(
            'circuit',
            { x: W * 0.5, y: 450 },
            {
              ...parts([
                ['battery', P(2, 2), P(2, 4)],
                ['wire', P(2, 2), P(5, 2)],
                ['switch', P(5, 2), P(5, 4), { closed: false }],
                ['wire', P(5, 2), P(9, 2)],
                ['bulb', P(9, 2), P(9, 4)],
                ['wire', P(9, 4), P(5, 4)],
                ['wire', P(5, 4), P(2, 4)],
              ]),
            },
          );
          return { board };
        },
        steps: () => [{ label: 'Predict', actions: [card('ci-c3')] }],
        cards: [
          {
            id: 'ci-c3',
            question: 'A wire is connected straight across the battery. What happens to the bulb?',
            options: ['It gets brighter', 'It goes out', 'Nothing changes'],
            answer: 1,
          },
        ],
      },
    ],
  },
];
