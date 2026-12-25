import type { Technique } from '../types';
import { JUMP_MEASURES, JUMP_MOMENTS, JUMP_PARTS, JUMP_SOURCES, jumpDemo, jumpDrills, jumpLooksRight } from './jumpHit';

// The spike from the outside or the middle. What it shares with the jump serve is in jumpHit.ts.
export const spike: Technique = {
  id: 'spike',
  name: 'Spike',
  about: 'The attack at the net: run-up, jump, and hit down into the court.',
  hit: 'you hit the ball',
  sideQuestion: 'Which hand do you hit with?',
  sideNames: { left: 'Left hand', right: 'Right hand' },
  film: {
    before: 1.7, after: 1,
    tips: [
      'Place the phone to the side of your run-up, about 6 to 8 metres away, at hip height. Choose the side of your hitting arm.',
      'Your whole run-up, the jump and the landing have to be in the picture, with room above you.',
      'Only you in the picture: ask the setter to stand outside it, or let a partner toss the ball from there.',
      'One spike per clip. Choose 60 pictures per second if your phone offers it.',
    ],
  },
  ball: { diameterCm: 21, massKg: 0.27, lies: false, find: true, carry: false },
  parts: Object.values(JUMP_PARTS),
  motion: { forward: 'travel', hitJoint: 'wrist', hitBy: 'whip', minSpeed: 3, looksRight: jumpLooksRight, moments: JUMP_MOMENTS, measures: JUMP_MEASURES },
  questions: [
    { id: 'wait', part: 'approach', text: 'Did you wait for the set before you started to run?', fix: 'Watch the ball leave the setter\'s hands, then go. Late and fast is better than early and slow.' },
    { id: 'snap', part: 'contact', text: 'Did the ball go down into the court with topspin?', fix: 'Hit the upper half of the ball with an open hand and let the wrist follow over it.' },
    { id: 'net', part: 'landing', text: 'Did you land on both feet, without touching the net?', fix: 'Take off a little further from the net and jump up, not forward.' },
  ],
  drills: [
    ...jumpDrills('sp'),
    { id: 'sp-tossed', part: 'whole', name: 'Spike a tossed ball', why: 'An even toss lets you think about your own movement.', gear: 'Net, balls, partner', places: ['field'], sets: 4, reps: 5, rest: 90, demo: [-1.5, 0.9],
      steps: ['Your partner tosses the ball high, close to the net.', 'Wait until the ball is in the air, then take your run-up.', 'Think of one thing only: the part you worked on today.'], easier: 'Catch the ball at the highest point instead.', harder: 'Hit cross-court and down the line in turn.' },
    { id: 'sp-shadow', part: 'whole', name: 'Whole spike without a ball', why: 'The whole movement where there is no net.', gear: 'Space for four steps', places: ['wall', 'home'], sets: 3, reps: 5, rest: 60, demo: [-1.5, 0.9],
      steps: ['Imagine a set and start your run-up late.', 'Jump, draw the arm and hit at the top.', 'Without much space, walk the steps and only make a small jump.'] },
  ],
  tests: [
    { id: 'zone', name: 'Ten spikes', about: 'How well you place ten tossed balls.', tries: 10, kind: 'choice',
      outcomes: [{ label: 'In the chosen half', points: 2 }, { label: 'In the court', points: 1 }, { label: 'Net or out', points: 0 }],
      setup: ['A partner tosses the same high ball every time.', 'Choose the left or the right half of the court and always use the same one.', 'Spike 10 times.'] },
    { id: 'reach', name: 'Jump and reach', about: 'How high your hand gets with a full run-up.', tries: 3, kind: 'number', unit: 'cm', step: 1, start: 260, max: 400,
      setup: ['Measure along a high wall, or ask someone to film your hand next to a marked pole.', 'Take your full run-up and touch the highest point you can.', 'Rest one minute between tries.'] },
  ],
  demo: jumpDemo({ t: -1.5, x: 1.6, y: 1.2 }, { x: 11, y: -4 }),
  sources: JUMP_SOURCES,
};
