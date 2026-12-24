import type { Drill, Measure, MomentRule, Part, Technique } from '../types';
import type { Pose } from '../ui/figure';

// What the jump serve and the spike have in common: run-up, jump, arm swing, contact in the air, landing.
//
// Where the ranges come from: spike jumps of elite women and men (run-up 2.9 and 3.8 m/s, long step 1.2 and 1.5 m,
// knee of the hitting side about 90 to 96°, arms about 110° behind the body, jump 0.37 and 0.64 m), jump serves of young
// players (run-up 2.6 to 2.8 m/s, elbow 120 to 133° at the ball) and college players (spike 146°). They are widened,
// because most people here are no professionals. Starting values; a coach should check them.
export const JUMP_SOURCES: NonNullable<Technique['sources']> = [
  { label: 'Study of spike jumps in elite women and men', url: 'https://iris.unicas.it/bitstream/11580/91401/1/02640414.2019.pdf' },
  { label: 'Study of jump serves in three age groups', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10402994/' },
  { label: 'Study of arm angles in serves and spikes', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3445065' },
];

export const JUMP_PARTS = {
  approach: { id: 'approach', name: 'Run-up', about: 'Slow to fast, with a long step before the last one.' },
  jump: { id: 'jump', name: 'Jump', weight: 1.2, about: 'Both arms swing back, knees bend, then everything goes up.' },
  swing: { id: 'swing', name: 'Arm swing', about: 'Elbow high and back, then a fast whip.' },
  contact: { id: 'contact', name: 'Contact', weight: 1.2, about: 'At the top of the jump, high and in front of you.' },
  landing: { id: 'landing', name: 'Landing', weight: 0.8, about: 'On both feet, with soft knees.' },
} satisfies Record<string, Part>;

/** A jump, and the hitting hand above the head. */
export const jumpLooksRight: NonNullable<Technique['motion']>['looksRight'] = (m, hit) => m.inAir(hit) && m.at('main.wrist', hit).y > m.at('nose', hit).y;

export const JUMP_MOMENTS: MomentRule[] = [
  { id: 'takeoff', label: 'Take-off', find: (m, at) => m.takeoff(at.hit, 0.6) },
  { id: 'draw', label: 'Arm drawn', find: (m, at) => (at.takeoff === undefined ? undefined : m.least((t) => m.at('main.elbow', t).x - m.mid('shoulder', t).x, at.takeoff, at.hit - 0.04)?.t) },
  { id: 'landing', label: 'Landing', find: (m, at) => m.landing(at.hit, 0.7) },
];

export const JUMP_MEASURES: Measure[] = [
  {
    id: 'speed', part: 'approach', label: 'Speed of the run-up', unit: 'm/s', good: [1.9, 4.6], limit: [0.4, 6.5],
    // Before the last two steps turn the run into a jump.
    value: (m, at) => { if (at.takeoff === undefined) return undefined; const [a, b] = [Math.max(m.start, at.takeoff - 0.75), at.takeoff - 0.2]; return b - a < 0.2 ? undefined : (m.mid('hip', b).x - m.mid('hip', a).x) / (b - a); },
    low: 'You arrive slowly, so there is little speed to turn into height. Start slowly and quicken over the last steps.',
    ok: 'You arrive with good speed.',
    high: 'You run in very fast, which is hard to turn into height. Slow down a little and keep the last steps quick.',
  },
  {
    id: 'long', part: 'approach', label: 'Long step', unit: '% of height', good: [42, 95], limit: [15, 125],
    value: (m, at) => { const x = at.takeoff === undefined ? undefined : m.most((t) => Math.abs(m.at('main.ankle', t).x - m.at('other.ankle', t).x), at.takeoff - 0.9, at.takeoff - 0.1); return x && (x.value / m.height) * 100; },
    low: 'Your steps stay short. Make the step before the last one long and low, then close quickly.',
    ok: 'A long step sets up your jump.',
    high: 'Your long step is so long that you sink into it. Shorten it a little.',
  },
  {
    id: 'crouch', part: 'jump', label: 'Knee before take-off', unit: '°', good: [75, 128], limit: [45, 168],
    value: (m, at) => (at.takeoff === undefined ? undefined : m.least((t) => m.knee('main', t), at.takeoff - 0.4, at.takeoff)?.value),
    low: 'You sink very deep before the jump, which makes it slow. Stay a little higher.',
    ok: 'Your knees bend well before the jump.',
    high: 'Your legs stay nearly straight before the jump. Bend the knees more, so they can push.',
  },
  {
    id: 'back', part: 'jump', label: 'Arms swung back', unit: '°', good: [48, 140], limit: [0, 175],
    value: (m, at) => { const x = at.takeoff === undefined ? undefined : m.least((t) => { const a = m.armAngle('other', t); return a > 90 ? 0 : a; }, at.takeoff - 0.5, at.takeoff - 0.05); return x && -x.value; },
    low: 'Your arms hardly swing back, so they can\'t lift you. Swing both far behind you on the long step.',
    ok: 'Both arms swing far back and help you up.',
    high: 'Both arms swing far back and help you up.',
  },
  {
    id: 'height', part: 'jump', label: 'Height of the jump', unit: '% of height', good: [14, 45], limit: [2, 60],
    value: (m, at) => { const top = at.takeoff === undefined ? undefined : m.most((t) => m.mid('hip', t).y, at.takeoff, at.hit + 0.25); return top && ((top.value - m.mid('hip', at.takeoff!).y) / m.height) * 100; },
    low: 'You don\'t get far off the ground yet. Knees, arms and a quick last step all add height.',
    ok: 'You get well off the ground.',
    high: 'You get well off the ground.',
  },
  {
    id: 'elbow', part: 'swing', label: 'Elbow above the shoulder', unit: 'cm', good: [-8, 45], limit: [-35, 65],
    value: (m, at) => { const low = at.draw === undefined ? undefined : m.least((t) => m.at('main.elbow', t).y - m.at('main.shoulder', t).y, at.draw - 0.06, at.hit); return low && low.value * 100; },
    low: 'Your elbow drops before the hit. Keep it at the height of your shoulder or higher.',
    ok: 'Your elbow stays high.',
    high: 'Your elbow stays high.',
  },
  {
    id: 'bend', part: 'swing', label: 'Bend of the elbow', unit: '°', good: [45, 125], limit: [20, 172],
    value: (m, at) => (at.draw === undefined ? undefined : m.elbow('main', at.draw)),
    low: 'Your arm is folded very tightly. Open it a little so it comes through in time.',
    ok: 'Your arm is bent well, ready to whip.',
    high: 'Your arm stays almost straight when you draw it. Bend the elbow, hand beside your ear.',
  },
  {
    id: 'front-arm', part: 'swing', label: 'Other hand above the shoulder', unit: 'cm', good: [3, 75], limit: [-40, 90], weight: 0.7,
    value: (m, at) => { const x = at.takeoff === undefined ? undefined : m.most((t) => m.at('other.wrist', t).y - m.at('other.shoulder', t).y, at.takeoff, at.hit - 0.04); return x && x.value * 100; },
    low: 'Your other arm hangs down. Lift it towards the ball: it opens your chest and helps you aim.',
    ok: 'Your other arm points up to the ball.',
    high: 'Your other arm points up to the ball.',
  },
  {
    id: 'arm', part: 'contact', label: 'Elbow at the ball', unit: '°', good: [130, 180], limit: [85, 181],
    value: (m, at) => m.elbow('main', at.hit),
    low: 'Your elbow is bent a lot at the ball. Reach up, so you hit from higher.',
    ok: 'You reach well for the ball.',
    high: 'You reach well for the ball.',
  },
  {
    id: 'above', part: 'contact', label: 'Hand above your head', unit: 'cm', good: [28, 75], limit: [0, 95],
    value: (m, at) => (m.at('main.wrist', at.hit).y - m.at('nose', at.hit).y) * 100,
    low: 'You hit the ball low, close to your head. Meet it at the highest point you can reach.',
    ok: 'You meet the ball high above you.',
    high: 'You meet the ball high above you.',
  },
  {
    id: 'front', part: 'contact', label: 'Hand in front of the shoulder', unit: 'cm', good: [-3, 48], limit: [-32, 75],
    value: (m, at) => (m.at('main.wrist', at.hit).x - m.at('main.shoulder', at.hit).x) * 100,
    low: 'The ball is behind you when you hit it. Stay behind it, so you can hit it in front of you.',
    ok: 'You meet the ball in front of your shoulder.',
    high: 'You reach far forward for the ball. Get closer to it before you jump.',
  },
  {
    id: 'top', part: 'contact', label: 'From the top of the jump to the hit', unit: 's', good: [-0.11, 0.1], limit: [-0.25, 0.24], weight: 0.7,
    value: (m, at) => { const top = m.most((t) => m.mid('hip', t).y, at.takeoff ?? at.hit - 0.4, at.hit + 0.3); return top && at.hit - top.t; },
    low: 'You hit on the way up. Wait a moment, or jump a little earlier.',
    ok: 'You hit at the top of your jump.',
    high: 'You hit when you are already falling. Jump a little later, or swing earlier.',
  },
  {
    id: 'soft', part: 'landing', label: 'Knee after landing', unit: '°', good: [80, 150], limit: [50, 178],
    value: (m, at) => { if (at.landing === undefined || m.end - at.landing < 0.1) return undefined; const x = m.least((t) => (m.knee('main', t) + m.knee('other', t)) / 2, at.landing, at.landing + 0.35); return x?.value; },
    low: 'You sink very deep when you land. Catch yourself a little earlier.',
    ok: 'Your knees give way softly when you land.',
    high: 'You land with stiff legs, which is hard on your knees. Bend them as you touch the ground.',
  },
  {
    id: 'steady', part: 'landing', label: 'Bend forward after landing', unit: '°', good: [-8, 45], limit: [-30, 70], weight: 0.6,
    value: (m, at) => (at.landing === undefined ? undefined : -m.leanBack(Math.min(m.end, at.landing + 0.15))),
    low: 'You fall backwards when you land. Hit the ball a little further in front of you.',
    ok: 'You land in balance.',
    high: 'You fold far forward when you land. Keep your chest up.',
  },
];

/** Drills both techniques use. The first letters keep the ids of each technique its own. */
export const jumpDrills = (id: string): Drill[] => [
  { id: `${id}-warm`, part: 'warmup', name: 'Ankles, hips and shoulders', why: 'Jumping and hitting need warm joints. Never skip it.', gear: 'None', places: ['field', 'wall', 'home'], sets: 2, seconds: 90, rest: 15,
    steps: ['Jog or march on the spot, then swing each leg.', 'Circle your arms, small to large, both ways.', 'Do a few easy squats, then five small jumps with soft landings.'] },
  { id: `${id}-steps`, part: 'approach', name: 'Slow, long, quick-quick', why: 'The rhythm of the steps makes the jump, not the speed.', gear: 'None', places: ['field', 'wall', 'home'], sets: 3, reps: 6, rest: 30, demo: [-1.5, -0.35],
    steps: ['With the right hand: left foot, long right, quick left. With the left hand the other way round.', 'Say it aloud: slow, long, quick-quick.', 'Stop before the jump, knees bent and arms behind you.'], easier: 'Walk through it.', harder: 'Add a small jump at the end.' },
  { id: `${id}-marks`, part: 'approach', name: 'Steps on marks', why: 'Marks show whether your long step is really long.', gear: 'Tape or 3 markers', places: ['field', 'wall', 'home'], sets: 3, reps: 6, rest: 40, demo: [-1.5, -0.35],
    steps: ['Mark where each foot lands in a good run-up.', 'Hit the marks, first slowly, then faster.', 'The gap before the last two contacts is the largest.'] },
  { id: `${id}-arms`, part: 'jump', name: 'Arms back, arms up', why: 'A strong arm swing adds height without more leg power.', gear: 'None', places: ['field', 'wall', 'home'], sets: 3, reps: 5, rest: 60, demo: [-0.7, 0],
    steps: ['Stand with both feet side by side.', 'Swing both arms far back while the knees bend.', 'Swing them up and jump. Land softly and start again from standing.'], easier: 'Do it without leaving the ground.' },
  { id: `${id}-reach`, part: 'jump', name: 'Run up and reach', why: 'Turns the speed of the run-up into height.', gear: 'Wall or net', places: ['field', 'wall'], sets: 3, reps: 4, rest: 75, demo: [-1.5, 0.35],
    steps: ['Take your full run-up along the wall or net, not towards it.', 'Jump and reach as high as you can.', 'Rest fully. Stop when the jumps get lower.'] },
  { id: `${id}-bow`, part: 'swing', name: 'Bow and arrow', why: 'Makes the high elbow a habit.', gear: 'None', places: ['field', 'wall', 'home'], sets: 3, reps: 10, rest: 30, demo: [-0.3, 0],
    steps: ['Lift both arms in front of you.', 'Draw the hitting elbow back at shoulder height. The other hand points up.', 'Reach up through the hit in slow motion.'] },
  { id: `${id}-throw`, part: 'swing', name: 'Throw down', why: 'A throw has the same whip as the hit.', gear: 'Ball', places: ['field', 'wall'], sets: 3, reps: 8, rest: 45, demo: [-0.2, 0.15],
    steps: ['Stand 3 metres from a wall and hold the ball in your hitting hand.', 'Draw the arm, elbow high.', 'Throw the ball onto the floor in front of the wall, so that it bounces up and back.'], easier: 'Use a tennis ball.' },
  { id: `${id}-wall`, part: 'contact', name: 'Hits to floor and wall', why: 'Many clean contacts in a short time, without jumping.', gear: 'Ball, wall', places: ['wall'], sets: 3, reps: 12, rest: 45, demo: [-0.15, 0.12],
    steps: ['Stand 3 to 4 metres from the wall.', 'Hit the ball onto the floor, so that it comes back from the wall.', 'Open hand, wrist over the ball, contact in front of you.'], easier: 'Catch the ball after every hit.' },
  { id: `${id}-touch`, part: 'contact', name: 'Highest point', why: 'You learn where your arm is long and the ball still in front.', gear: 'Wall', places: ['wall', 'home'], sets: 2, reps: 10, rest: 30, demo: [-0.15, 0.05],
    steps: ['Stand one step from a wall, side by side feet, and reach up with the hitting hand.', 'Touch the wall at the highest point just in front of your shoulder.', 'Draw the arm and find the same spot again, softly.'] },
  { id: `${id}-self`, part: 'contact', name: 'Toss and hit standing', why: 'Contact first, the jump comes later.', gear: 'Ball', places: ['field'], sets: 3, reps: 8, rest: 45, demo: [-0.15, 0.12],
    steps: ['Toss the ball just above your reach.', 'Hit it over the net or to a partner from standing.', 'Roll your hand over the ball, so it spins forward.'] },
  { id: `${id}-stick`, part: 'landing', name: 'Land and hold', why: 'Soft landings on both feet protect your knees.', gear: 'None', places: ['field', 'wall', 'home'], sets: 3, reps: 5, rest: 45, demo: [0, 0.9],
    steps: ['Jump at half power.', 'Land on both feet at once, first the balls of the feet, then the heels.', 'Hold for two seconds: knees over the toes, not falling inwards.'], harder: 'Add the arm swing in the air.' },
  { id: `${id}-quiet`, part: 'landing', name: 'Quiet landings', why: 'You hear a stiff landing before you feel it.', gear: 'None', places: ['field', 'wall', 'home'], sets: 2, reps: 6, rest: 45, demo: [0.1, 0.9],
    steps: ['Make small jumps forward.', 'Land so softly that you hear almost nothing.', 'Take a breath between jumps.'] },
];

/** The body of a full approach, hit in the air at 0, landing. The ball is added by each technique. */
const BODY: Omit<Pose, 'ball'>[] = [
  { t: -1.5, on: 'main', foot: -1.6, back: -4, main: [19, 32], other: [-3, 34], mainArm: [5, 15], otherArm: [10, 15] },
  { t: -1.2, on: 'main', foot: -1.36, lift: 0.03, back: -8, main: [-2, 42], other: [53, 45], mainArm: [15, 25], otherArm: [-10, 20] },
  { t: -1, on: 'other', foot: -0.86, back: -12, main: [19, 88], other: [19, 40], mainArm: [10, 20], otherArm: [10, 20] },
  { t: -0.8, on: 'other', foot: -0.84, lift: 0.05, back: -18, main: [65, 65], other: [-37, 8], mainArm: [-40, 10], otherArm: [-40, 10] },
  { t: -0.62, on: 'main', foot: -0.12, back: -26, main: [55, 67], other: [43, 106], mainArm: [-88, 5], otherArm: [-88, 5] },
  { t: -0.47, on: 'other', foot: 0.12, back: -28, main: [43, 92], other: [67, 73], mainArm: [-60, 10], otherArm: [-60, 10] },
  { t: -0.32, on: 'other', foot: 0.1, lift: 0.05, back: -6, main: [-1, 23], other: [23, 28], mainArm: [110, 25], otherArm: [125, 15] },
  { t: -0.2, on: 'other', foot: 0, air: [0.13, 0.72], back: 6, main: [-15, 50], other: [5, 35], mainArm: [205, -60], otherArm: [140, 10] },
  { t: -0.1, on: 'other', foot: 0, air: [0.2, 0.794], back: 8, main: [-25, 60], other: [0, 30], mainArm: [255, -95], otherArm: [125, 10] },
  { t: 0, on: 'other', foot: 0, air: [0.26, 0.813], back: -6, main: [0, 30], other: [15, 20], mainArm: [172, -14], otherArm: [50, 50] },
  { t: 0.12, on: 'other', foot: 0, air: [0.32, 0.764], back: -12, main: [12, 22], other: [18, 20], mainArm: [120, 0], otherArm: [20, 60] },
  { t: 0.25, on: 'other', foot: 0, air: [0.39, 0.622], back: -10, main: [14, 25], other: [18, 24], mainArm: [80, 15], otherArm: [20, 50] },
  { t: 0.32, on: 'other', foot: 0.5, back: -10, main: [20, 40], other: [28, 35], mainArm: [60, 25], otherArm: [40, 40] },
  { t: 0.5, on: 'other', foot: 0.5, back: -28, main: [34, 84], other: [47, 85], mainArm: [40, 40], otherArm: [40, 40] },
  { t: 0.9, on: 'other', foot: 0.5, back: -6, main: [13, 38], other: [24, 40], mainArm: [15, 20], otherArm: [15, 20] },
];
const HIT = { x: 0.36, y: 1.53 };
/** Gravity in body heights. */
const G = 5.45;
/** The ball starts at a time and place, meets the hand at 0, and then flies with the given speed. */
export const jumpDemo = (from: { t: number; x: number; y: number }, after: { x: number; y: number }, before: Omit<Pose, 'ball'>[] = []): Pose[] => [...before, ...BODY].map((p) => {
  if (p.t >= 0) return { ...p, ball: [HIT.x + after.x * p.t, HIT.y + after.y * p.t - (G / 2) * p.t ** 2] };
  const [dt, all] = [Math.max(0, p.t - from.t), -from.t];
  const up = (HIT.y - from.y + (G / 2) * all ** 2) / all;
  return { ...p, ball: [from.x + ((HIT.x - from.x) * dt) / all, from.y + up * dt - (G / 2) * dt ** 2] };
});
