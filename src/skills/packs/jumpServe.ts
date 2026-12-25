import type { Technique } from '../types';
import { JUMP_MEASURES, JUMP_MOMENTS, JUMP_PARTS, JUMP_SOURCES, jumpDemo, jumpDrills, jumpLooksRight } from './jumpHit';

// The jump serve with topspin. Everything from the run-up on is shared with the spike (jumpHit.ts); the toss is its own.
export const jumpServe: Technique = {
  id: 'jump-serve',
  name: 'Jump serve',
  about: 'The powerful serve with topspin: toss, run-up, jump, and hit at the top.',
  hit: 'you hit the ball',
  sideQuestion: 'Which hand do you hit with?',
  sideNames: { left: 'Left hand', right: 'Right hand' },
  film: {
    before: 2.4, after: 1,
    tips: [
      'Place the phone to the side of you, about 7 to 9 metres away, at hip height. Choose the side of your hitting arm.',
      'Your whole run-up, the jump and the landing have to be in the picture, with room above you.',
      'Only you in the picture, with the light behind the phone. The phone stands still.',
      'One serve per clip. Choose 60 pictures per second if your phone offers it.',
    ],
  },
  ball: { diameterCm: 21, massKg: 0.27, lies: false, find: true, carry: false },
  parts: [
    { id: 'toss', name: 'Toss', weight: 1.2, about: 'High and in front of you, always the same.' },
    ...Object.values(JUMP_PARTS),
  ],
  motion: {
    forward: 'travel', hitJoint: 'wrist', hitBy: 'whip', minSpeed: 3, looksRight: jumpLooksRight,
    moments: [
      // One or both hands lift the ball, before the arms swing back for the jump.
      { id: 'toss', label: 'Toss', find: (m, at) => m.most((t) => m.topHand(t), at.hit - 2.1, at.hit - 0.7)?.t },
      ...JUMP_MOMENTS,
    ],
    measures: [
      {
        id: 'release', part: 'toss', label: 'Hand at the end of the toss', unit: '% of height', good: [72, 125], limit: [42, 150],
        value: (m, at) => (at.toss === undefined ? undefined : (m.topHand(at.toss) / m.height) * 100),
        low: 'Your hand stops low when you toss. Lift the ball with a long arm until your hand is at shoulder height.',
        ok: 'You lift the ball with a long arm.',
        high: 'You lift the ball with a long arm.',
      },
      {
        id: 'rhythm', part: 'toss', label: 'From toss to hit', unit: 's', good: [0.95, 1.7], limit: [0.6, 2.2],
        value: (_m, at) => (at.toss === undefined ? undefined : at.hit - at.toss),
        low: 'There is little time between toss and hit, so you have to rush. Toss higher.',
        ok: 'Your toss gives you enough time for the run-up and the jump.',
        high: 'The ball is in the air for a long time, which makes it hard to meet. Toss a little lower.',
      },
      ...JUMP_MEASURES,
      // Elite players reach 20 to 30 m/s. Below about 10 m/s no ball gets from the end line over the net.
      {
        id: 'power', part: 'contact', label: 'Speed of the ball', unit: 'm/s', good: [14, 32], limit: [7, 42], weight: 2, ball: true,
        value: (m) => m.flight?.speed,
        low: 'The ball leaves your hand slowly for a jump serve. Use the speed of your run-up and whip your arm through the ball.',
        ok: 'The ball leaves your hand with good speed.',
        high: 'The ball is extremely fast. Check the marks of the ball in the replay.',
      },
    ],
  },
  questions: [
    { id: 'place', part: 'toss', text: 'Did the toss go straight ahead, in front of your hitting shoulder, into the court?', fix: 'Practise the toss alone: it should land in front of you, inside the court, in line with your hitting shoulder.' },
    { id: 'spin', part: 'contact', text: 'Did the ball spin forward and dip?', fix: 'Hit the ball with an open hand and roll your wrist over the top of it.' },
    { id: 'feet', part: 'landing', text: 'Did you land on both feet?', fix: 'Practise jumps without a ball and land on both feet every time.' },
  ],
  drills: [
    ...jumpDrills('js'),
    { id: 'js-toss', part: 'toss', name: 'Toss and let it land', why: 'Most missed jump serves start with the toss.', gear: 'Ball, 1 marker', places: ['field', 'wall'], sets: 3, reps: 8, rest: 30, demo: [-2.2, -1.2],
      steps: ['Lay a marker where the ball should land: two to three steps in front of you, in line with your hitting shoulder.', 'Toss high, with a long arm and some forward spin.', 'Let the ball land. Look how close it is to the marker.'], harder: 'Take the first two steps of your run-up as well.' },
    { id: 'js-lift', part: 'toss', name: 'Long arm lift', why: 'A long, slow arm sends the ball to the same place every time.', gear: 'Ball or rolled-up socks', places: ['field', 'wall', 'home'], sets: 3, reps: 8, rest: 30, demo: [-2.2, -1.3],
      steps: ['Hold the ball in front of you with a straight arm.', 'Lift it to shoulder height and let it go. Indoors, toss it low.', 'Your arm goes on pointing to the ball.'] },
    { id: 'js-catch', part: 'toss', name: 'Toss, run up, catch', why: 'Joins toss and jump without the pressure of the hit.', gear: 'Ball', places: ['field'], sets: 3, reps: 5, rest: 60, demo: [-2.2, 0],
      steps: ['Toss as in a serve and take your full run-up.', 'Jump and catch the ball with both hands above your head.', 'If you have to reach back or run after it, change the toss.'] },
    { id: 'js-full', part: 'whole', name: 'Jump serves at 70 percent', why: 'Control first. Power comes from good timing.', gear: 'Net, balls', places: ['field'], sets: 4, reps: 5, rest: 90, demo: [-2.2, 0.9],
      steps: ['Use the same routine before every serve: breathe, look, toss.', 'Take off behind the end line and hit with 70 percent of your power.', 'Think of one thing only: the part you worked on today.'], easier: 'Serve from inside the court.' },
    { id: 'js-shadow', part: 'whole', name: 'Whole serve without a ball', why: 'The whole movement where there is no net.', gear: 'Space for four steps', places: ['wall', 'home'], sets: 3, reps: 5, rest: 60, demo: [-2.2, 0.9],
      steps: ['Go through toss, run-up, jump and hit without a ball.', 'Without much space, walk the steps and only make a small jump.', 'Land on both feet and hold for a second.'] },
  ],
  tests: [
    { id: 'zone', name: 'Ten jump serves', about: 'How many go in, and how many go where you want.', tries: 10, kind: 'choice',
      outcomes: [{ label: 'In the chosen half', points: 2 }, { label: 'In the court', points: 1 }, { label: 'Net or out', points: 0 }],
      setup: ['Choose the left or the right half of the court and always use the same one.', 'Serve 10 times with your normal power.', 'Take about 20 seconds between serves.'] },
    { id: 'toss', name: 'Toss to the marker', about: 'How steady your toss is.', tries: 10, kind: 'choice',
      outcomes: [{ label: 'Within one foot length', points: 2 }, { label: 'Within one step', points: 1 }, { label: 'Further away', points: 0 }],
      setup: ['Lay a marker where a perfect toss would land.', 'Toss 10 times at your normal height and let the ball land.'] },
  ],
  demo: jumpDemo({ t: -1.55, x: -1.3, y: 1 }, { x: 11, y: -0.5 }, [
    { t: -2.2, on: 'main', foot: -1.75, back: -2, main: [4, 8], other: [4, 8], mainArm: [30, 10], otherArm: [25, 15] },
    { t: -1.85, on: 'main', foot: -1.7, back: -2, main: [6, 12], other: [8, 20], mainArm: [55, 8], otherArm: [25, 20] },
    { t: -1.6, on: 'main', foot: -1.66, back: 0, main: [8, 14], other: [14, 24], mainArm: [115, 5], otherArm: [20, 20] },
  ]),
  sources: JUMP_SOURCES,
};
