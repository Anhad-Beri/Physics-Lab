import Matter from 'matter-js';
import { mainBody } from '../../equipment/base';
import { surfacePoint } from '../../equipment/surfaces';
import { buildTemplate, caption, card, G, release, TOP, W, type TemplateDef } from './build';
import type { LessonJSON } from '../schema';

/**
 * "Welcome to LiveLab" (T137): opened on the very first run. A short tour where each scene shows one
 * idea: throw, draw, graphs + replay, and a prediction card. Built at runtime (not a catalog template).
 */
export const WELCOME: TemplateDef = {
  id: 'welcome',
  icon: '👋',
  title: 'Welcome to LiveLab',
  summary: 'A 2-minute tour: throw, draw, graph, replay and predict.',
  tags: ['welcome', 'tour'],
  scenes: [
    {
      id: 'welcome-throw',
      title: 'Grab and throw',
      caption: {
        title: '👋 Welcome to LiveLab',
        text: 'Pinch (or drag) the ball and throw it. Pinch-hold empty space (or press E) for more',
      },
      notes:
        'This is your stage: everything on it is recorded, while these notes and the panels are not. Pinch the ball between thumb and index finger (or drag it with the mouse), move, and let go to throw it. Pinch and hold on empty space, or press E, to open the equipment menu and add something. Press → (or hold a peace sign) for the next scene.',
      build(lab) {
        const ball = lab.add('ball', { x: W * 0.35, y: G - 30 }, { name: 'Ball' });
        const box = lab.add('box', { x: W * 0.62, y: G - 40 }, { mass: 2, name: 'Box' });
        return { ball, box };
      },
      tools: () => ({ vectors: true }),
    },
    {
      id: 'welcome-draw',
      title: 'Draw with chalk',
      caption: {
        title: '✏️ Draw it',
        text: 'Press D for chalk. With the shape pen, a circle becomes a ball and a triangle a ramp',
      },
      notes:
        'Press D (or use the ✏️ Draw menu) to pick a pen. Chalk is for annotations; it stays on this scene. With the shape pen, a drawn circle snaps to a ball and a triangle with a level base snaps to a ramp; press U right away to keep your drawing instead. The solid pen turns any slope you draw into a track. Palm-swipe or press X to erase.',
      build(lab) {
        const ball = lab.add('ball', { x: W * 0.2, y: TOP + 40 }, { frozen: true, name: 'Ball' });
        return { ball };
      },
      steps: ({ ball }) => [{ label: 'Drop the ball', actions: [release(ball)] }],
    },
    {
      id: 'welcome-graphs',
      title: 'Graphs and replay',
      caption: {
        title: '📈 Graphs and replay',
        text: 'Press Space to release, then Q for an instant replay',
      },
      notes:
        'The ball rolls down a 20° ramp with a live speed–time graph pinned to it. Press Space (or hold a thumbs-up) to release it. Press Q (or hold the call-me sign) for an instant replay of the last seconds, and S for slow motion. Select any object to see its numbers, and press G for its graphs or F for a free-body diagram.',
      build(lab) {
        const ramp = lab.add('ramp', { x: W * 0.42, y: G - 140 }, { angle: 20, mu: 0.3 });
        const ball = lab.add('ball', surfacePoint(ramp, 0.12, 31), {
          frozen: true,
          name: 'Ball',
          angle: mainBody(ramp)!.angle,
        });
        return { ramp, ball };
      },
      tools: ({ ball }) => ({
        trails: true,
        graphs: [{ id: 'welcome-g1', thingId: ball.id, kind: 'v', pinned: true }],
      }),
      steps: ({ ball }) => [{ label: 'Release', actions: [release(ball)] }],
    },
    {
      id: 'welcome-predict',
      title: 'Ask the class',
      caption: { title: '🗳 Predict first', text: 'In a vacuum, which lands first? Choose, then release' },
      notes:
        'Prediction cards make students commit before they see the answer. Press → to show the card, let the class vote (in a live class they vote on their phones), then press Space to reveal and release. There is no air here, so the feather and the bowling ball land together. Make your own card with 🗳 Ask or type: ask Question | A | *B.',
      world: { air: false },
      build(lab) {
        const feather = lab.add('feather', { x: W * 0.4, y: TOP + 20 }, { frozen: true, name: 'Feather' });
        const bowling = lab.add(
          'bowling',
          { x: W * 0.6, y: TOP + 20 },
          { frozen: true, name: 'Bowling ball' },
        );
        // Same drop height: line the bottoms up so they land together on the same frame.
        const fb = mainBody(feather)!;
        const dy = mainBody(bowling)!.bounds.max.y - fb.bounds.max.y;
        Matter.Body.setPosition(fb, { x: fb.position.x, y: fb.position.y + dy });
        return { feather, bowling };
      },
      tools: () => ({ strobe: true }),
      steps: ({ feather, bowling }) => [
        { label: 'Predict', actions: [card('welcome-c1')] },
        {
          label: 'Drop both',
          actions: [release(feather, bowling), caption('🪶 Same time', 'Without air, all masses fall at g')],
        },
      ],
      cards: [
        {
          id: 'welcome-c1',
          question: 'In a vacuum, which lands first?',
          options: ['The feather', 'The bowling ball', 'They land together'],
          answer: 2,
        },
      ],
    },
  ],
};

/** The welcome lesson with stable ids. */
export const welcomeLesson = (): LessonJSON => buildTemplate(WELCOME);
