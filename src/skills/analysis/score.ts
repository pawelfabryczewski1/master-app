// From body points to scores: finds the key moments, takes the pack's measures, and picks what to work on first.
import type { Measure, Range, Ranges, Technique } from '../types';
import { Motion, Unseen, type MotionOptions, type Vec } from './motion';
import type { Track } from './track';

/** `hit` and `auto`: the app found the ball by itself. */
export interface BallMarks { rest?: Vec; a?: Vec & { t: number }; b?: Vec & { t: number }; hit?: number; auto?: boolean }
/** yes 100, partly 60, no 25 points. */
export type Answer = 'yes' | 'partly' | 'no';
const POINTS: Record<Answer, number> = { yes: 100, partly: 60, no: 25 };
const LOWEST = 0;
/** Goes up when judging changes, so that stored clips are judged again. */
export const RULES = 3;

export type Problem = 'noBody' | 'lost' | 'small' | 'front' | 'slow' | 'other';
/** Why a measure was left out. ball: not found, not marked. The last four happen only in videos of others: camera moved, speed or height not known, moment not marked. */
export type Missing = 'unseen' | 'fps' | 'ball' | 'camera' | 'slow' | 'height' | 'moment';
export interface CheckResult { id: string; part: string; score: number; value?: number; side: 'low' | 'ok' | 'high'; weight: number }
export interface BallResult { speed: number; angle: number; carry?: number }
export interface Analysis {
  /** Real seconds in the clip. */
  moments: Record<string, number>;
  checks: CheckResult[];
  /** Measures left out: not visible, or too few pictures per second. */
  missed: { id: string; why: Missing }[];
  parts: Record<string, number>;
  total?: number;
  focus?: string;
  ball?: BallResult;
  /** The clip can't be trusted at all. */
  problem?: Problem;
  /** It can, with a warning. */
  hint?: 'front' | 'fps' | 'cut' | 'ball';
  /** Seen so much from the front that angles can't be compared with another video. */
  front?: boolean;
  rules?: number;
}

export const rangeFor = (r: Ranges, aim?: string): Range => (Array.isArray(r) ? r as unknown as Range : (r as Record<string, Range>)[aim ?? ''] ?? Object.values(r)[0] as Range);

/** 100 inside the good range, falling evenly to the lowest at the limit. */
export function points(value: number, good: Range, limit: Range): number {
  if (value >= good[0] && value <= good[1]) return 100;
  const [near, far] = value < good[0] ? [good[0], limit[0]] : [good[1], limit[1]];
  const share = far === near ? 1 : Math.min(1, Math.abs(value - near) / Math.abs(far - near));
  return Math.round(100 - share * (100 - LOWEST));
}

/**
 * Half average, half the weakest: a serve is as good as its worst fault lets it be. With the average alone, one
 * fault that ruins everything disappears among many small things done right.
 */
const together = (list: { score: number; weight: number }[]): number => {
  const average = list.reduce((s, x) => s + x.score * x.weight, 0) / list.reduce((s, x) => s + x.weight, 0);
  return Math.round((average + Math.min(...list.map((x) => x.score))) / 2);
};

export type Level = 'strong' | 'close' | 'work';
export const levelOf = (score: number): Level => (score >= 85 ? 'strong' : score >= 65 ? 'close' : 'work');

/** Scores per part from single checks, the total, and the weakest part. */
export function sum(tech: Pick<Technique, 'parts'>, checks: CheckResult[]): Pick<Analysis, 'parts' | 'total' | 'focus'> {
  const parts: Record<string, number> = {};
  for (const p of tech.parts) {
    const mine = checks.filter((c) => c.part === p.id);
    if (mine.length) parts[p.id] = together(mine);
  }
  const known = tech.parts.filter((p) => p.id in parts);
  // Half of the parts is not a judgement of the whole.
  const enough = known.length * 2 > tech.parts.length;
  const focus = known.reduce<string | undefined>((low, p) => (low === undefined || parts[p.id] < parts[low] ? p.id : low), undefined);
  return { parts, focus, total: enough ? together(known.map((p) => ({ score: parts[p.id], weight: p.weight ?? 1 }))) : undefined };
}

export const answered = (tech: Technique, answers: Record<string, Answer> = {}): CheckResult[] => tech.questions.flatMap((q) => {
  const a = answers[q.id];
  return a ? [{ id: q.id, part: q.part, score: POINTS[a], side: a === 'yes' ? 'ok' as const : 'low' as const, weight: 1 }] : [];
});

/** Flight with air drag, without spin, from the ground. */
export function carry(speed: number, angle: number, diameter: number, mass: number): number {
  const k = (0.5 * 1.2 * 0.25 * Math.PI * (diameter / 2) ** 2) / mass;
  let [x, y, vx, vy] = [0, 0, speed * Math.cos((angle * Math.PI) / 180), speed * Math.sin((angle * Math.PI) / 180)];
  if (vy <= 0) return 0;
  const dt = 0.01;
  do {
    const v = Math.hypot(vx, vy);
    vx -= k * v * vx * dt; vy -= (9.81 + k * v * vy) * dt;
    x += vx * dt; y += vy * dt;
  } while (y > 0);
  return x;
}

export function ballFlight(m: Motion, marks: BallMarks, ball: NonNullable<Technique['ball']>, slow: number, hit?: number): BallResult | undefined {
  const { a, b } = marks;
  if (!a || !b) return undefined;
  const [first, last] = a.t <= b.t ? [a, b] : [b, a];
  const dt = (last.t - first.t) / slow;
  if (dt < 0.004) return undefined;
  const [p, q] = [m.marked(first), m.marked(last)];
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  // Between the marks it was already falling; this is how it left the hand or foot.
  const since = hit === undefined ? 0 : Math.min(0.3, Math.max(0, (first.t + last.t) / 2 / slow - hit));
  const [vx, vy] = [dx / dt, dy / dt + 9.81 * since];
  const speed = Math.hypot(vx, vy);
  // Faster than any ball ever kicked or hit: a wrong mark.
  if (speed < 1 || speed > 60) return undefined;
  const angle = (Math.atan2(vy, Math.abs(vx)) * 180) / Math.PI;
  return { speed, angle, carry: ball.carry ? carry(speed, angle, ball.diameterCm / 100, ball.massKg) : undefined };
}

export interface Judge extends Omit<MotionOptions, 'forward'> {
  aim?: string;
  /** Where the person said the ball is hit, in seconds of the clip. */
  mark: number;
  /** Moments the person corrected, in real seconds. */
  fixed?: Record<string, number>;
  ball?: BallMarks;
  answers?: Record<string, Answer>;
  /** Set for videos that were not filmed for this app. What is unknown is never guessed: those measures are left out. */
  foreign?: { /** The camera moved. */ moving: boolean; noSlow: boolean; noHeight: boolean };
}

const NEEDS: Record<Measure['unit'], NonNullable<Measure['needs']>> = { '°': 'angle', '% of height': 'length', cm: 'length', s: 'time', 'm/s': 'speed' };
/** What a video can't tell. */
function blocked(m: Measure, f: NonNullable<Judge['foreign']>): Missing | undefined {
  const needs = m.needs ?? NEEDS[m.unit];
  if (f.moving && (needs === 'length' || needs === 'speed')) return 'camera';
  if (f.noSlow && (needs === 'time' || needs === 'speed')) return 'slow';
  if (f.noHeight && (m.unit === 'cm' || m.unit === 'm/s')) return 'height';
  return undefined;
}
/** Possible speeds of a slow motion nobody knows. */
const SPEEDS = [1, 2, 4, 8];
/** Degrees or percent that a value may differ between them and still be trusted. */
const STEADY = 6;

/** Judged once for every possible speed. Only what comes out the same each time counts. */
function anySpeed(tech: Technique, track: Track, o: Judge): Analysis {
  const real = (at: Record<string, number> | undefined, by: number) => at && Object.fromEntries(Object.entries(at).map(([k, t]) => [k, t / by]));
  const all = SPEEDS.map((slow) => judge(tech, track, { ...o, slow, fixed: real(o.fixed, slow) }));
  const first = all[0];
  const checks: CheckResult[] = [];
  const missed = [...first.missed];
  for (const c of first.checks) {
    const same = all.map((a) => a.checks.find((x) => x.id === c.id)?.value);
    if (c.value === undefined || same.every((v) => v !== undefined && Math.abs(v - c.value!) <= STEADY)) checks.push(c);
    else missed.push({ id: c.id, why: 'slow' });
  }
  return { ...first, checks, missed, ...sum(tech, checks) };
}

export const analyse = (tech: Technique, track: Track | undefined, o: Judge): Analysis =>
  (track && tech.motion && o.foreign?.noSlow ? anySpeed(tech, track, o) : judge(tech, track, o));

function judge(tech: Technique, track: Track | undefined, o: Judge): Analysis {
  const own = answered(tech, o.answers);
  const base = (problem?: Problem): Analysis => ({ moments: {}, missed: [], checks: own, ...sum(tech, own), problem, rules: RULES });
  const rules = tech.motion;
  if (!rules || !track) return base();
  const slow = o.slow ?? 1;

  const foreign = o.foreign;
  // Then speeds and heights in the picture say nothing, so only marked moments count.
  const byHand = !!foreign && (foreign.moving || foreign.noSlow);
  let m: Motion;
  try { m = new Motion(track, { ...o, forward: foreign?.moving ? 'feet' : rules.forward }); } catch (e) { if (e instanceof Unseen) return base('noBody'); throw e; }
  if (m.found < 0.6) return base('lost');
  // Others are followed in an enlarged piece of the picture, so they may be smaller.
  if (m.size < (foreign ? 0.08 : 0.2)) return base('small');
  if (m.frontal > 0.85) return base('front');

  const mark = o.mark / slow;
  const joint = `main.${rules.hitJoint}` as const;
  const peak = m.most((t) => m.speed(joint, t), mark - 0.25, mark + 0.25);
  if (!peak) return base('noBody');
  if (!byHand && peak.value < rules.minSpeed && m.fps >= 24) return base('slow');
  const highest = (from: number, to: number) => m.most((t) => m.at(joint, t).y, from, to)?.t ?? peak.t;
  // The arms also swing up fast at take-off, so moments near the mark count more.
  const whip = () => m.most((t) => m.speed(joint, t) * (1 - Math.abs(t - mark) / 0.4), mark - 0.25, mark + 0.25)?.t ?? peak.t;
  const find = { mark: () => mark, speed: () => peak.t, height: () => highest(mark - 0.2, mark + 0.2), whip: () => { const t = whip(); return highest(t - 0.06, t + 0.06); } };
  const found = byHand ? mark : find[rules.hitBy]();
  const moments: Record<string, number> & { hit: number } = { hit: o.fixed?.hit ?? (byHand || o.ball?.hit === undefined ? found : o.ball.hit / slow) };
  const guard = <T>(run: () => T): T | undefined => { try { return run(); } catch (e) { if (e instanceof Unseen) return undefined; throw e; } };
  if (!byHand && guard(() => rules.looksRight(m, moments.hit)) === false) return base('other');
  for (const r of rules.moments) {
    const t = o.fixed?.[r.id] ?? (byHand ? undefined : guard(() => r.find(m, moments)));
    if (t !== undefined) moments[r.id] = t;
  }
  if (o.ball?.rest) m.ball = m.marked(o.ball.rest);

  const ball = tech.ball && o.ball && !byHand ? ballFlight(m, o.ball, tech.ball, slow, moments.hit) : undefined;
  m.flight = ball;

  const missed: Analysis['missed'] = [];
  const checks: CheckResult[] = [];
  const take = (x: Measure) => {
    const why = foreign && blocked(x, foreign);
    if (why) return void missed.push({ id: x.id, why });
    if (x.minFps && m.fps < x.minFps) return void missed.push({ id: x.id, why: 'fps' });
    const value = guard(() => x.value(m, moments));
    if (value === undefined || !Number.isFinite(value)) return void missed.push({ id: x.id, why: x.ball ? 'ball' : byHand && rules.moments.some((r) => moments[r.id] === undefined) ? 'moment' : 'unseen' });
    const good = rangeFor(x.good, o.aim);
    checks.push({ id: x.id, part: x.part, value, score: points(value, good, rangeFor(x.limit, o.aim)), side: value < good[0] ? 'low' : value > good[1] ? 'high' : 'ok', weight: x.weight ?? 1 });
  };
  rules.measures.forEach(take);
  const all = [...checks, ...own];
  return {
    moments, missed, checks: all, ...sum(tech, all),
    ball, rules: RULES, front: m.frontal > 0.7,
    hint: missed.some((x) => x.why === 'ball') ? 'ball' : m.feet < 0.7 ? 'cut' : m.frontal > 0.7 ? 'front' : missed.some((x) => x.why === 'fps') ? 'fps' : undefined,
  };
}
