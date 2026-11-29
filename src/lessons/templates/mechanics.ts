import { mainBody } from '../../equipment/base';
import { surfacePoint } from '../../equipment/surfaces';
import { caption, card, G, release, tool, TOP, W, world, type TemplateDef } from './build';

/** Templates 1–5 (spec 05 §8): kinematics, Newton's laws, friction, energy, momentum. */
export const MECHANICS: TemplateDef[] = [
  {
    id: 'kinematics',
    icon: '🏃',
    title: 'Kinematics',
    summary: 'Constant velocity, free fall with a v–t graph, and projectiles.',
    tags: ['kinematics', 'motion'],
    scenes: [
      {
        id: 'kin-velocity',
        title: 'Constant velocity',
        caption: { title: '🛒 Constant velocity', text: 'Equal distances in equal times. Press ▶ Release' },
        notes:
          'This cart has almost no friction and no thruster, so once it moves it keeps the same speed. The strobe leaves a copy every fixed time interval. Ask students what they notice about the spacing of the copies. Equal spacing means equal distances in equal times, which is what constant velocity means. Point out the speed readout staying the same.',
        build(lab) {
          const cart = lab.add(
            'cart',
            { x: W * 0.15, y: G - 30 },
            { mass: 1, F: 0, frozen: true, name: 'Cart' },
          );
          cart.launchV = { x: 2, y: 0 };
          return { cart };
        },
        tools: () => ({ strobe: true, vectors: true }),
        steps: ({ cart }) => [
          { label: 'Predict', actions: [card('kin-c1')] },
          { label: 'Release', actions: [release(cart)] },
        ],
        cards: [
          {
            id: 'kin-c1',
            question: 'The cart moves at a steady speed. How will the strobe copies be spaced?',
            options: ['Getting further apart', 'Evenly spaced', 'Getting closer together'],
            answer: 1,
          },
        ],
      },
      {
        id: 'kin-freefall',
        title: 'Free fall',
        caption: { title: '⬇️ Free fall', text: 'v grows by 9.8 m/s every second. Watch the v–t graph' },
        notes:
          'The ball starts at rest and falls with no air resistance. The strobe copies get further apart because the ball speeds up. The v–t graph is a straight line, and its slope is g, about 9.8 m/s². Ask a student to read two points off the graph and work out the slope. Then switch gravity to the Moon and ask how the line changes.',
        build(lab) {
          const ball = lab.add('ball', { x: W * 0.5, y: TOP + 20 }, { frozen: true, name: 'Ball' });
          return { ball };
        },
        tools: ({ ball }) => ({
          strobe: true,
          graphs: [{ id: 'kin-g1', thingId: ball.id, kind: 'v', pinned: true }],
        }),
        steps: ({ ball }) => [
          { label: 'Predict', actions: [card('kin-c2')] },
          { label: 'Drop', actions: [release(ball)] },
          {
            label: 'On the Moon',
            notes: 'Reset with R, then release again: the graph line is six times less steep.',
            actions: [world({ g: 1.62, gName: 'Moon' }), caption('🌙 Moon', 'Same ball, g = 1.62 m/s²')],
          },
        ],
        cards: [
          {
            id: 'kin-c2',
            question: 'What shape will the speed–time graph of a falling ball be?',
            options: ['Flat line', 'Straight line going up', 'Curve that levels off'],
            answer: 1,
          },
        ],
      },
      {
        id: 'kin-projectile',
        title: 'Projectiles',
        caption: { title: '🎯 Projectiles', text: 'Range R = v₀² sin 2θ / g. Which angle goes furthest?' },
        notes:
          'The launcher shows the predicted path as a dashed line before it fires. Horizontal and vertical motion are independent: the horizontal speed stays constant while gravity changes the vertical speed. Fire at 30°, 45° and 60° and compare the ranges in the readout. Students should find 45° goes furthest, and that 30° and 60° land at the same place.',
        build(lab) {
          const launcher = lab.add('launcher', { x: W * 0.12, y: G }, { angle: 45, v0: 8, strobe: true });
          return { launcher };
        },
        tools: () => ({ trails: true }),
        steps: () => [
          { label: 'Predict', actions: [card('kin-c3')] },
          { label: 'Fire', notes: 'Press Space or tap the barrel to fire.', actions: [release()] },
        ],
        cards: [
          {
            id: 'kin-c3',
            question: 'Which launch angle gives the longest range?',
            options: ['30°', '45°', '60°', '75°'],
            answer: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'newton',
    icon: '🍎',
    title: "Newton's laws",
    summary: 'F = ma with a thruster cart, action–reaction collisions, and inertia.',
    tags: ['forces', 'newton'],
    scenes: [
      {
        id: 'nl-fma',
        title: 'F = ma',
        caption: { title: '🚀 F = ma', text: 'Same force, more mass, less acceleration' },
        notes:
          'Each cart has a thruster pushing with 10 N. The top readout shows the predicted acceleration F/m next to the measured value. Release both and ask which reaches the end first. Then change the mass of one cart in the panel and run it again. Students should see that doubling the mass halves the acceleration.',
        build(lab) {
          const a = lab.add(
            'cart',
            { x: W * 0.12, y: G - 30 },
            { mass: 2, F: 10, frozen: true, name: '2 kg cart' },
          );
          const b = lab.add('platform', { x: W * 0.5, y: G - 260 }, { length: 15 });
          const c = lab.add(
            'cart',
            { x: W * 0.12, y: G - 290 },
            { mass: 4, F: 10, frozen: true, name: '4 kg cart' },
          );
          void b;
          return { a, c };
        },
        tools: () => ({ vectors: true }),
        steps: ({ a, c }) => [
          { label: 'Predict', actions: [card('nl-c1')] },
          { label: 'Go', actions: [release(a, c)] },
        ],
        cards: [
          {
            id: 'nl-c1',
            question: 'Both carts get the same 10 N push. Which accelerates more?',
            options: ['The 2 kg cart', 'The 4 kg cart', 'They are the same'],
            answer: 0,
          },
        ],
      },
      {
        id: 'nl-reaction',
        title: 'Action and reaction',
        caption: { title: '💥 Action–reaction', text: 'Each cart pushes the other with an equal force' },
        notes:
          'Two frictionless carts collide. Newton’s third law says the forces on each are equal in size and opposite in direction, even though the masses differ. Turn on force vectors to see the contact forces during the impact. The lighter cart changes speed more because the same force has a bigger effect on a smaller mass. This links to F = ma from the last scene.',
        build(lab) {
          const common = { frozen: true, mu: 0, bounce: 0.8 };
          const a = lab.add(
            'box',
            { x: W * 0.25, y: G - 33 },
            { ...common, mass: 1, v: { x: 4, y: 0 }, name: 'Cart A (1 kg)' },
          );
          const b = lab.add(
            'box',
            { x: W * 0.65, y: G - 46 },
            { ...common, mass: 3, size: 1.4, color: '#ff8a5c', name: 'Cart B (3 kg)' },
          );
          return { a, b };
        },
        tools: () => ({ vectors: true }),
        steps: ({ a, b }) => [
          { label: 'Predict', actions: [card('nl-c2')] },
          { label: 'Collide', actions: [tool({ fbd: true }), release(a, b)] },
        ],
        cards: [
          {
            id: 'nl-c2',
            question: 'During the crash, which cart feels the bigger force?',
            options: ['The light cart', 'The heavy cart', 'Both feel the same force'],
            answer: 2,
          },
        ],
      },
      {
        id: 'nl-inertia',
        title: 'Inertia',
        caption: { title: '🧺 Inertia', text: 'Pull the "tablecloth" fast: the box barely moves' },
        notes:
          'This is the tablecloth trick. The belt moves fast under a box with very little friction. Because friction is small and acts only for a short time, the box gets almost no push and stays nearly where it was. An object at rest stays at rest unless a large enough force acts on it. Try increasing the belt friction in the panel to show the box being dragged along.',
        build(lab) {
          const belt = lab.add('conveyor', { x: W * 0.5, y: G - 120 }, { length: 8, v: 6, mu: 0.05 });
          const box = lab.add(
            'box',
            { x: W * 0.5, y: G - 160 },
            { mass: 2, mu: 0.05, frozen: true, name: 'Box' },
          );
          return { belt, box };
        },
        steps: ({ box }) => [
          { label: 'Predict', actions: [card('nl-c3')] },
          { label: 'Release', actions: [release(box)] },
        ],
        cards: [
          {
            id: 'nl-c3',
            question: 'The belt moves fast under a slippery box. What happens to the box?',
            options: ['It shoots off with the belt', 'It mostly stays put', 'It flies up'],
            answer: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'friction',
    icon: '📐',
    title: 'Friction and inclines',
    summary: 'Find the slip angle (tan θ = μ) and compare ice with rubber.',
    tags: ['friction', 'forces', 'inclines'],
    scenes: [
      {
        id: 'fr-slip',
        title: 'Slip angle',
        caption: { title: '📐 When does it slip?', text: 'Raise the ramp until the box slides: tan θ = μ' },
        notes:
          'The box has a friction coefficient of 0.5 against the ramp. Static friction holds it until the slope pulls harder than friction can resist. That happens when tan θ equals μ, so for μ = 0.5 the box should start sliding at about 27°. Raise the ramp angle in 5° steps and ask students to call out when it starts moving. The free-body diagram shows friction growing until it reaches its limit.',
        build(lab) {
          const ramp = lab.add('ramp', { x: W * 0.5, y: G - 150 }, { angle: 15, mu: 0.5 });
          const b = mainBody(ramp)!;
          const box = lab.add('box', surfacePoint(ramp, 0.3, 33), {
            mass: 2,
            mu: 0.5,
            frozen: true,
            angle: b.angle,
            name: 'Box',
          });
          return { ramp, box };
        },
        tools: () => ({ fbd: true }),
        steps: ({ box }) => [
          { label: 'Predict', actions: [card('fr-c1')] },
          { label: 'Release', actions: [release(box)] },
        ],
        cards: [
          {
            id: 'fr-c1',
            question: 'With μ = 0.5, at about what angle will the box start to slide?',
            options: ['15°', '27°', '45°', '60°'],
            answer: 1,
          },
        ],
      },
      {
        id: 'fr-materials',
        title: 'Ice vs rubber',
        caption: { title: '🧊 Ice vs rubber', text: 'Same ramp, different materials' },
        notes:
          'Both blocks start at the same height on identical ramps. Ice has a tiny friction coefficient and slides almost freely, while rubber grips. Ask students to predict which reaches the bottom first and why. The free-body diagrams show the friction arrow is much bigger on the rubber block. Real-life links: winter tyres, ice skates and climbing shoes.',
        build(lab) {
          const r1 = lab.add('ramp', { x: W * 0.28, y: G - 150 }, { angle: 30, mu: 0.3 });
          const r2 = lab.add('ramp', { x: W * 0.72, y: G - 150 }, { angle: 30, mu: 0.3 });
          const ice = lab.add('box', surfacePoint(r1, 0.2, 33), {
            material: 'ice',
            frozen: true,
            angle: mainBody(r1)!.angle,
            name: 'Ice block',
          });
          const rubber = lab.add('box', surfacePoint(r2, 0.2, 33), {
            material: 'rubber',
            frozen: true,
            angle: mainBody(r2)!.angle,
            name: 'Rubber block',
          });
          return { ice, rubber };
        },
        tools: () => ({ fbd: true }),
        steps: ({ ice, rubber }) => [
          { label: 'Predict', actions: [card('fr-c2')] },
          { label: 'Release', actions: [release(ice, rubber)] },
        ],
        cards: [
          {
            id: 'fr-c2',
            question: 'Which block reaches the bottom first?',
            options: ['Ice', 'Rubber', 'Both together'],
            answer: 0,
          },
        ],
      },
    ],
  },
  {
    id: 'energy',
    icon: '🎢',
    title: 'Work and energy',
    summary: 'A roller coaster with energy bars, a pendulum and a spring launcher.',
    tags: ['energy', 'work'],
    scenes: [
      {
        id: 'en-coaster',
        title: 'Roller coaster',
        caption: { title: '🎢 Roller coaster', text: 'PE turns into KE and back. The total stays the same' },
        notes:
          'The ball starts at the top of a smooth track. The energy bars show gravitational potential energy turning into kinetic energy on the way down and back again on the way up. Ask whether the ball can ever rise higher than where it started. Without friction the total stays constant, so it can only reach its starting height. You can draw your own track with the track pen to test new shapes.',
        build(lab) {
          const track = lab.add(
            'track',
            { x: W * 0.5, y: G - 200 },
            {
              mu: 0,
              points: [
                { x: 140, y: 230 },
                { x: 330, y: 560 },
                { x: 560, y: 720 },
                { x: 800, y: 600 },
                { x: 1020, y: 720 },
                { x: 1250, y: 520 },
                { x: 1460, y: 300 },
              ],
            },
          );
          const ball = lab.add('ball', { x: 165, y: 200 }, { frozen: true, bounce: 0, name: 'Coaster ball' });
          return { track, ball };
        },
        tools: ({ ball }) => ({ energy: { thingId: ball.id, pinned: true } }),
        steps: ({ ball }) => [
          { label: 'Predict', actions: [card('en-c1')] },
          { label: 'Release', actions: [release(ball)] },
        ],
        cards: [
          {
            id: 'en-c1',
            question: 'Can the ball climb higher than where it started?',
            options: ['Yes, if it goes fast enough', 'No, at most the same height', 'Only on a steep track'],
            answer: 1,
          },
        ],
      },
      {
        id: 'en-pendulum',
        title: 'Pendulum energy',
        caption: { title: '🕰️ Pendulum energy', text: 'Highest point: all PE. Lowest point: all KE' },
        notes:
          'A pendulum swaps energy between potential and kinetic twice every swing. At the ends of the swing the bob stops for an instant, so all its energy is potential. At the bottom it moves fastest and the energy is all kinetic. Ask where the bob is moving fastest, then check with the energy bars. The total line staying flat shows energy is conserved.',
        build(lab) {
          const pend = lab.add('pendulum', { x: W * 0.5, y: TOP }, { length: 4, angle: 40 });
          return { pend };
        },
        tools: ({ pend }) => ({ energy: { thingId: pend.id, pinned: true } }),
        steps: () => [{ label: 'Predict', actions: [card('en-c2')] }],
        cards: [
          {
            id: 'en-c2',
            question: 'Where is the pendulum bob moving fastest?',
            options: ['At the ends of the swing', 'At the bottom', 'Halfway down'],
            answer: 1,
          },
        ],
      },
      {
        id: 'en-spring',
        title: 'Spring energy',
        caption: { title: '🌀 Spring energy', text: 'Elastic PE = ½kx². Stretch it more, it bounces higher' },
        notes:
          'The block hangs on a spring that has been pulled down past its resting point. Elastic potential energy is ½kx², so doubling the stretch stores four times the energy. When released, that energy becomes kinetic and gravitational energy as the block bounces. Compare the two springs: same k, but one is stretched twice as far. Ask students to predict how much higher the second one rises.',
        build(lab) {
          const s1 = lab.add(
            'spring',
            { x: W * 0.35, y: TOP },
            { k: 40, mass: 1, stretch: 0.45, name: 'Small stretch' },
          );
          const s2 = lab.add(
            'spring',
            { x: W * 0.65, y: TOP },
            { k: 40, mass: 1, stretch: 0.7, name: 'Big stretch' },
          );
          return { s1, s2 };
        },
        tools: ({ s2 }) => ({ energy: { thingId: s2.id, pinned: false } }),
        steps: () => [{ label: 'Predict', actions: [card('en-c3')] }],
        cards: [
          {
            id: 'en-c3',
            question: 'If you double the stretch of a spring, the stored energy…',
            options: ['doubles', 'stays the same', 'quadruples'],
            answer: 2,
          },
        ],
      },
    ],
  },
  {
    id: 'momentum',
    icon: '💥',
    title: 'Momentum',
    summary: 'Elastic vs inelastic collisions with Σp, and an explosion.',
    tags: ['momentum', 'collisions'],
    scenes: [
      {
        id: 'mo-elastic',
        title: 'Elastic vs inelastic',
        caption: {
          title: '💥 Elastic vs inelastic',
          text: 'Σp is conserved either way. Kinetic energy is not',
        },
        notes:
          'The top pair bounce perfectly (restitution 1), the bottom pair stick together (restitution 0). Watch the Σp readout: total momentum is the same before and after in both collisions. Kinetic energy is only conserved in the elastic one; in the inelastic one some becomes heat and sound. Ask students to predict the final speed of the stuck pair using conservation of momentum. For 1 kg at 4 m/s hitting 1 kg at rest, they should get 2 m/s.',
        build(lab) {
          lab.add('platform', { x: W * 0.5, y: G - 300 }, { length: 15, mu: 0 });
          const e = { frozen: true, mu: 0, bounce: 1 };
          const a = lab.add(
            'box',
            { x: W * 0.15, y: G - 333 },
            { ...e, mass: 1, v: { x: 4, y: 0 }, name: 'A (elastic)' },
          );
          const b = lab.add(
            'box',
            { x: W * 0.55, y: G - 333 },
            { ...e, mass: 1, color: '#ff8a5c', name: 'B (elastic)' },
          );
          const i = { frozen: true, mu: 0, bounce: 0 };
          const c = lab.add(
            'box',
            { x: W * 0.15, y: G - 33 },
            { ...i, mass: 1, v: { x: 4, y: 0 }, name: 'C (sticky)' },
          );
          const d = lab.add(
            'box',
            { x: W * 0.55, y: G - 33 },
            { ...i, mass: 1, color: '#ff8a5c', name: 'D (sticky)' },
          );
          return { a, b, c, d };
        },
        tools: () => ({ momentum: true }),
        steps: ({ a, b, c, d }) => [
          { label: 'Predict', actions: [card('mo-c1')] },
          { label: 'Collide', actions: [release(a, b, c, d)] },
        ],
        cards: [
          {
            id: 'mo-c1',
            question: '1 kg at 4 m/s hits a 1 kg block at rest and they stick. Their speed after is…',
            options: ['4 m/s', '2 m/s', '1 m/s', '0 m/s'],
            answer: 1,
          },
        ],
      },
      {
        id: 'mo-explosion',
        title: 'Explosion',
        caption: { title: '🧨 Explosion', text: 'Start with Σp = 0, end with Σp = 0' },
        notes:
          'Two carts start at rest, pushed together against a compressed spring. Before release the total momentum is zero, so after the "explosion" it must still be zero. The lighter cart moves away faster so that its momentum balances the heavier one. Ask students to predict the speed ratio for a 1 kg and a 2 kg cart. The answer is 2 : 1, and the Σp readout stays at zero.',
        build(lab) {
          // The spring's push is the release velocities: 1 kg × 3 m/s left = 2 kg × 1.5 m/s right.
          const a = lab.add(
            'box',
            { x: W * 0.46, y: G - 33 },
            { mass: 1, mu: 0, frozen: true, v: { x: -3, y: 0 }, name: '1 kg cart' },
          );
          const b = lab.add(
            'box',
            { x: W * 0.54, y: G - 40 },
            {
              mass: 2,
              mu: 0,
              size: 1.2,
              color: '#ff8a5c',
              frozen: true,
              v: { x: 1.5, y: 0 },
              name: '2 kg cart',
            },
          );
          return { a, b };
        },
        tools: () => ({ momentum: true }),
        steps: ({ a, b }) => [
          { label: 'Predict', actions: [card('mo-c2')] },
          { label: 'Release', actions: [release(a, b)] },
        ],
        cards: [
          {
            id: 'mo-c2',
            question:
              'A spring pushes a 1 kg and a 2 kg cart apart. Compared to the 2 kg cart, the 1 kg cart moves…',
            options: ['at the same speed', 'twice as fast', 'half as fast'],
            answer: 1,
          },
        ],
      },
    ],
  },
];
