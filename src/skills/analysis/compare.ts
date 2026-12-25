// Two videos of the same technique next to each other: which picture belongs to which, and what differs.
// No browser code: tested in Node.
import type { Measure, Range, Technique } from '../types';
import { Motion, Unseen } from './motion';
import { rangeFor, type Analysis, type CheckResult, type Missing } from './score';
import type { Track } from './track';

/** What a clip and a benchmark have in common. */
export interface Filmed {
  side: 'left' | 'right';
  heightCm?: number;
  /** Missing = nobody knows. */
  slow?: number;
  /** Seconds of the video. */
  mark?: number;
  /** Real seconds, like the moments of the result. */
  fixed?: Record<string, number>;
  direction?: 1 | -1;
  result?: Analysis;
}
/** For drawing and angles, when nobody knows the height. Never used for metres that are shown. */
export const SOME_HEIGHT = 180;

/** The key moments besides the hit, of any technique. */
export const momentsOf = (tech: Technique): { id: string; label: string }[] => tech.motion?.moments ?? tech.moments ?? [];

/** Key moments in seconds of the video. The hit is always there. */
export function momentsIn(x: Filmed): Record<string, number> {
  const by = x.slow ?? 1;
  const real = { hit: (x.mark ?? 0) / by, ...x.fixed, ...x.result?.moments };
  return Object.fromEntries(Object.entries(real).map(([id, t]) => [id, t * by]));
}

export interface Anchor { id: string; a: number; b: number }
/** Moments both videos have, in an order that is the same in both. Those that contradict it are left out, never the hit. */
export function anchors(a: Record<string, number>, b: Record<string, number>): Anchor[] {
  const both = Object.keys(a).filter((id) => id in b).map((id) => ({ id, a: a[id], b: b[id] })).sort((x, y) => x.a - y.a || x.b - y.b);
  const hit = both.find((x) => x.id === 'hit');
  let best: Anchor[] = [];
  const grow = (from: number, chain: Anchor[]) => {
    if (chain.length > best.length && (!hit || chain.includes(hit))) best = chain;
    for (let i = from; i < both.length; i++) {
      const last = chain.at(-1);
      if (!last || (both[i].a - last.a > 1e-3 && both[i].b - last.b > 1e-3)) grow(i + 1, [...chain, both[i]]);
    }
  };
  grow(0, []);
  return best;
}

/** The time in b that belongs to a time in a: even between two moments, at normal speed outside them. */
export function lineUp(list: Anchor[], t: number, slowA?: number, slowB?: number): number {
  if (!list.length) return t;
  const [first, last] = [list[0], list.at(-1)!];
  const speed = (p?: Anchor, q?: Anchor) => (slowA && slowB ? slowB / slowA : p && q && p !== q ? (q.b - p.b) / (q.a - p.a) : 1);
  if (t <= first.a) return first.b + (t - first.a) * speed(first, list[1]);
  if (t >= last.a) return last.b + (t - last.a) * speed(list.at(-2), last);
  const i = list.findIndex((x) => x.a >= t);
  const [p, q] = [list[i - 1], list[i]];
  return p.b + ((t - p.a) / (q.a - p.a)) * (q.b - p.b);
}
/** Both at their own real speed, meeting only at the hit. */
export const realTime = (hitA: number, hitB: number, t: number, slowA: number, slowB: number) => hitB + ((t - hitA) * slowB) / slowA;

/**
 * work: the benchmark does it better. style: both are fine. notModel: here the benchmark is no example to follow.
 * angle: only different, for techniques nobody described ranges for.
 */
export type Kind = 'work' | 'style' | 'notModel' | 'angle';
export type Size = 'close' | 'some' | 'big';
export interface Difference { id: string; part?: string; label: string; unit: Measure['unit']; you: number; model: number; good?: Range; kind: Kind; gap: number; size: Size; /** For sorting. */ rank: number; /** What to do, from the pack. */ advice?: string }
export const sizeOf = (gap: number): Size => (gap < 0.25 ? 'close' : gap <= 0.6 ? 'some' : 'big');

/** 0 inside the good range, 1 at the limit. */
const outside = (v: number, good: Range, limit: Range): number => {
  const [edge, end] = v < good[0] ? [good[0], limit[0]] : [good[1], limit[1]];
  return v >= good[0] && v <= good[1] ? 0 : Math.abs(v - edge) / (Math.abs(end - edge) || 1);
};
/** A limit very close to the good range would make small differences look huge. */
const MOST = 2;

export function differ(tech: Technique, m: Measure, you: CheckResult, model: CheckResult, aim?: string): Difference {
  const [good, limit] = [rangeFor(m.good, aim), rangeFor(m.limit, aim)];
  const [a, b] = [you.value!, model.value!];
  const [outA, outB] = [outside(a, good, limit), outside(b, good, limit)];
  const kind: Kind = !outA && !outB ? 'style' : outA > outB ? 'work' : 'notModel';
  // On the side where one of them leaves the good range. Both inside: on the side the larger one lies.
  const from = outA ? a : outB ? b : Math.max(a, b);
  const low = from < good[0] || (!outA && !outB && good[0] - limit[0] > good[1] - limit[1] && a < b);
  const room = low ? Math.abs(good[0] - limit[0]) : Math.abs(limit[1] - good[1]);
  const gap = Math.min(MOST, Math.abs(a - b) / (room || 1));
  const weight = (m.weight ?? 1) * (tech.parts.find((p) => p.id === m.part)?.weight ?? 1);
  return { id: m.id, part: m.part, label: m.label, unit: m.unit, you: a, model: b, good, kind, gap, size: sizeOf(gap), rank: gap * weight, advice: kind === 'work' ? m[you.side] : undefined };
}

export type Why = Missing | 'unseen';
export interface Comparison {
  /** Everything that can be compared, largest first. */
  all: Difference[];
  /** The most important three. */
  top: Difference[];
  left: { id: string; label: string; why: Why; /** Whose video it is. */ who: 'you' | 'model' }[];
  /** No numbers at all, and why. */
  hidden?: 'front' | 'you' | 'model';
}

/** Compares what the analysis measured in both. */
export function compare(tech: Technique, you: Filmed, model: Filmed, aim?: string): Comparison {
  const none = (hidden: Comparison['hidden']): Comparison => ({ all: [], top: [], left: [], hidden });
  const [a, b] = [you.result, model.result];
  // From the front, every angle in the picture is another angle.
  if ([a, b].some((r) => r?.problem === 'front' || r?.hint === 'front')) return none('front');
  if (!a || a.problem) return none('you');
  if (!b || b.problem) return none('model');
  const all: Difference[] = [];
  const left: Comparison['left'] = [];
  for (const m of tech.motion?.measures ?? []) {
    const [x, y] = [a, b].map((r) => r.checks.find((c) => c.id === m.id && c.value !== undefined));
    if (x && y) { all.push(differ(tech, m, x, y, aim)); continue; }
    const [who, from] = y ? ['you' as const, a] : ['model' as const, b];
    left.push({ id: m.id, label: m.label, who, why: from.missed.find((k) => k.id === m.id)?.why ?? 'unseen' });
  }
  all.sort((p, q) => q.rank - p.rank);
  return { all, left, top: all.filter((d) => d.kind === 'work' && d.size !== 'close').slice(0, 3) };
}

export const motionOf = (tech: Technique, x: Filmed, track: Track | undefined): Motion | undefined => {
  if (!track) return undefined;
  try {
    return new Motion(track, { heightCm: x.heightCm ?? SOME_HEIGHT, side: x.side, forward: tech.motion?.forward ?? 'feet', slow: x.slow, direction: x.direction });
  } catch (e) { if (e instanceof Unseen) return undefined; throw e; }
};

const JOINTS = {
  'main.elbow': (m: Motion, t: number) => m.elbow('main', t), 'other.elbow': (m: Motion, t: number) => m.elbow('other', t),
  'main.knee': (m: Motion, t: number) => m.knee('main', t), 'other.knee': (m: Motion, t: number) => m.knee('other', t),
  lean: (m: Motion, t: number) => m.leanBack(t),
};
export type JointName = keyof typeof JOINTS;
/** So many degrees count as a full step from one end to the other. */
const TURN = 60;

/** Techniques without measures: angles at the shared moments. They are different, never better or worse. */
export function compareAngles(tech: Technique, you: Filmed & { motion?: Motion }, model: Filmed & { motion?: Motion }, names: Record<JointName, string>, hit: string): Comparison {
  const [a, b] = [you.motion, model.motion];
  if (!a) return { all: [], top: [], left: [], hidden: 'you' };
  if (!b) return { all: [], top: [], left: [], hidden: 'model' };
  if (Math.max(a.frontal, b.frontal) > 0.7) return { all: [], top: [], left: [], hidden: 'front' };
  const labels = Object.fromEntries([['hit', hit], ...momentsOf(tech).map((m) => [m.id, m.label])]);
  const all: Difference[] = [];
  for (const at of anchors(momentsIn(you), momentsIn(model))) {
    for (const [joint, value] of Object.entries(JOINTS) as [JointName, typeof JOINTS[JointName]][]) {
      try {
        const [x, y] = [value(a, at.a / (you.slow ?? 1)), value(b, at.b / (model.slow ?? 1))];
        const gap = Math.min(MOST, Math.abs(x - y) / TURN);
        all.push({ id: `${at.id}.${joint}`, label: `${names[joint]}, ${labels[at.id] ?? at.id}`, unit: '°', you: x, model: y, kind: 'angle', gap, size: sizeOf(gap), rank: gap });
      } catch (e) { if (!(e instanceof Unseen)) throw e; }
    }
  }
  all.sort((p, q) => q.rank - p.rank);
  return { all, left: [], top: all.filter((d) => d.size !== 'close').slice(0, 3) };
}

/** Points of the benchmark in the person's picture, in its pixels: same body size, hips on hips. */
export function overlay(you: Motion, tYou: number, model: Motion, tModel: number, mirror: boolean): { x: number; y: number; v: number }[] {
  const [p, q] = [you.pose(tYou), model.pose(tModel)];
  const hips = (l: typeof p) => ({ x: (l[HIPS[0]].x + l[HIPS[1]].x) / 2, y: (l[HIPS[0]].y + l[HIPS[1]].y) / 2 });
  const [a, b] = [hips(p), hips(q)];
  const f = you.tall / model.tall;
  return q.map((k) => ({ x: a.x + (k.x - b.x) * f * (mirror ? -1 : 1), y: a.y + (k.y - b.y) * f, v: k.v }));
}
/** Left and right hip among the stored points. */
const HIPS = [7, 8] as const;
