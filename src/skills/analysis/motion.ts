// A clip in metres and seconds, always moving to the right, with the kicking or hitting side called "main".
// The packs measure with it. Distances come from the person's height, so they are estimates.
import type { Joint, Limb } from '../types';
import { point, pointOf, POINTS, untangle, type Track } from './track';

export interface Vec { x: number; y: number }
export interface MotionOptions { heightCm: number; side: 'left' | 'right'; forward: 'travel' | 'feet'; /** 4 = filmed in slow motion that plays four times slower. */ slow?: number;
  /** Where forward is, when the picture alone can't tell. */
  direction?: 1 | -1 }

/** Lengths between joints as parts of body height (Drillis and Contini): trunk, thigh, shank. */
const CHAIN = 0.288 + 0.245 + 0.246;
const SEEN = 0.25;
/** Longest hole that is filled in, in seconds. */
const GAP = 0.15;
const SMOOTH = 0.016;
const EDGE = 0.01;

/** Thrown when a joint can't be seen well enough; the measure is then left out. */
export class Unseen extends Error {}

/** Outside the picture the model only guesses. */
const inside = (p: Vec) => p.x > -EDGE && p.x < 1 + EDGE && p.y > -EDGE && p.y < 1 + EDGE;
const percentile = (list: number[], q: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))];
const deg = (r: number) => (r * 180) / Math.PI;

export class Motion {
  /** Real time of every picture, in seconds. */
  readonly times: number[];
  readonly fps: number;
  readonly height: number;
  /** Part of the pictures with a body in it. */
  readonly found: number;
  /** Size of the body in the picture, as a part of its height. */
  readonly size: number;
  /** 0 = seen exactly from the side; about 1 = from the front. */
  readonly frontal: number;
  readonly direction: 1 | -1;
  /** Where the ball lies before it is hit, once the person marked it. */
  ball?: Vec;
  /** The ball after the hit, when it was found or marked: metres per second and degrees. */
  flight?: { speed: number; angle: number };
  private readonly slow: number;
  /** Pixels of the video for one metre at the person. */
  readonly metre: number;
  private readonly ground: number;
  private readonly w: number;
  private readonly h: number;
  private readonly side: 'left' | 'right';
  private readonly x: Float64Array[] = [];
  private readonly y: Float64Array[] = [];
  private readonly v: Float64Array[] = [];

  constructor(track: Track, o: MotionOptions) {
    const frames = untangle(track.frames);
    this.slow = o.slow ?? 1;
    this.w = track.width; this.h = track.height; this.side = o.side;
    this.height = o.heightCm / 100;
    this.times = frames.map((f) => f.t / this.slow);
    this.fps = track.fps * this.slow;
    const seen = frames.filter((f) => f.p);
    this.found = frames.length ? seen.length / frames.length : 0;
    if (seen.length < 5) throw new Unseen('no body');

    const count = seen[0].p!.length / 3;
    for (let i = 0; i < count; i++) this.fill(i, frames.map((f) => (f.p ? point(f.p, i) : null)));

    const px = (i: number) => frames.map((_, k) => ({ x: this.x[i][k], y: this.y[i][k] }));
    const long = (a: Limb, b: Limb) => Math.max(...(['left', 'right'] as const).map((s) => {
      const [p, q] = [px(pointOf(a, s)), px(pointOf(b, s))];
      return percentile(p.map((m, k) => Math.hypot(m.x - q[k].x, m.y - q[k].y)), 0.85);
    }));
    const trunk = long('shoulder', 'hip');
    const chain = trunk + long('hip', 'knee') + long('knee', 'ankle');
    this.metre = chain / (CHAIN * this.height);
    this.size = chain / CHAIN / this.h;
    const wide = px(pointOf('shoulder', 'left')).map((p, k) => Math.abs(p.x - this.x[pointOf('shoulder', 'right')][k]));
    this.frontal = percentile(wide, 0.5) / trunk;

    const feet = (['left', 'right'] as const).flatMap((s) => [...this.y[pointOf('toe', s)], ...this.y[pointOf('heel', s)]]);
    this.ground = percentile(feet, 0.9);
    this.direction = o.direction ?? this.forward(o.forward);
  }

  /** Fills short holes and takes the tremble out of one point. */
  private fill(i: number, list: ({ x: number; y: number; v: number } | null)[]) {
    const n = list.length;
    const [x, y, v] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    const good = list.flatMap((p, k) => (p ? [k] : []));
    for (let k = 0; k < n; k++) {
      const p = list[k];
      const after = good.find((g) => g >= k) ?? good.at(-1)!;
      const before = p ? k : good.findLast((g) => g <= k) ?? after;
      const [a, b] = [list[before]!, list[after]!];
      const f = after > before ? (this.times[k] - this.times[before]) / (this.times[after] - this.times[before]) : 0;
      x[k] = (a.x + (b.x - a.x) * f) * this.w;
      y[k] = (a.y + (b.y - a.y) * f) * this.h;
      v[k] = p ? (inside(p) ? p.v : 0) : this.times[after] - this.times[before] <= GAP && after > before ? Math.min(a.v, b.v) : 0;
    }
    const soft = (src: Float64Array) => src.map((_, k) => {
      let sum = 0; let weight = 0;
      for (let j = Math.max(0, k - 6); j <= Math.min(n - 1, k + 6); j++) {
        const w = Math.exp(-(((this.times[j] - this.times[k]) / SMOOTH) ** 2) / 2);
        sum += src[j] * w; weight += w;
      }
      return sum / weight;
    });
    this.x[i] = soft(x); this.y[i] = soft(y); this.v[i] = v;
  }

  private forward(how: MotionOptions['forward']): 1 | -1 {
    const mid = (l: Limb, k: number) => (this.x[pointOf(l, 'left')][k] + this.x[pointOf(l, 'right')][k]) / 2;
    const feet = percentile(this.times.map((_, k) => mid('toe', k) - mid('heel', k)), 0.5);
    const travel = mid('hip', this.times.length - 1) - mid('hip', 0);
    return (how === 'travel' && Math.abs(travel) > 0.3 * this.metre ? travel : feet) < 0 ? -1 : 1;
  }

  /** Height of the body in pixels of the video. */
  get tall() { return this.metre * this.height; }
  /** All points at a time, in pixels of the video, and how well each is seen. */
  pose(t: number): { x: number; y: number; v: number }[] {
    const [a, b, f] = this.around(t);
    return Array.from({ length: POINTS }, (_, i) => ({ x: this.x[i][a] + (this.x[i][b] - this.x[i][a]) * f, y: this.y[i][a] + (this.y[i][b] - this.y[i][a]) * f, v: Math.min(this.v[i][a], this.v[i][b]) }));
  }
  get picture() { return { w: this.w, h: this.h }; }
  /** Fastest over a stretch of time: single pictures jump. */
  fastest = (j: Joint, from: number, to: number) => this.most((t) => this.speed(j, t), from, to)?.value;
  /** Part of the pictures with both feet in them. */
  get feet() { const all = (['left', 'right'] as const).map((s) => this.v[pointOf('ankle', s)]); return this.times.filter((_, k) => all.every((v) => v[k] > 0)).length / this.times.length; }

  get start() { return this.times[0]; }
  get end() { return this.times.at(-1)!; }

  private index(j: Joint): number {
    if (j === 'nose') return 0;
    const [who, limb] = j.split('.') as ['main' | 'other', Limb];
    const side = (who === 'main') === (this.side === 'left') ? 'left' : 'right';
    return pointOf(limb, side);
  }

  /** Where a joint is in the picture, in pixels, also when it is hard to see. */
  pixel(j: Joint, t: number): Vec | undefined {
    const i = this.index(j);
    const [a, b, f] = this.around(t);
    return this.v[i][a] || this.v[i][b] ? { x: this.x[i][a] + (this.x[i][b] - this.x[i][a]) * f, y: this.y[i][a] + (this.y[i][b] - this.y[i][a]) * f } : undefined;
  }

  private around(t: number): [number, number, number] {
    const T = this.times;
    if (t <= T[0]) return [0, 0, 0];
    if (t >= T.at(-1)!) return [T.length - 1, T.length - 1, 0];
    let b = 1;
    while (T[b] < t) b++;
    return [b - 1, b, (t - T[b - 1]) / (T[b] - T[b - 1])];
  }

  /** Where a joint is, in metres: x forward, y above the ground. */
  at(j: Joint, t: number): Vec {
    const i = this.index(j);
    const [a, b, f] = this.around(t);
    if (Math.max(this.v[i][a], this.v[i][b]) < SEEN) throw new Unseen(j);
    return this.metres(this.x[i][a] + (this.x[i][b] - this.x[i][a]) * f, this.y[i][a] + (this.y[i][b] - this.y[i][a]) * f);
  }

  private metres = (px: number, py: number): Vec => ({ x: (px / this.metre) * this.direction, y: (this.ground - py) / this.metre });
  /** A point marked in the picture (parts of its width and height). */
  marked = (p: Vec): Vec => this.metres(p.x * this.w, p.y * this.h);
  /** Middle between both sides. */
  mid(l: Limb, t: number): Vec {
    const [a, b] = [this.at(`main.${l}`, t), this.at(`other.${l}`, t)];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  /** Angle at b between a and c: 180 = straight. */
  angle(a: Joint, b: Joint, c: Joint, t: number): number {
    const [p, q, r] = [this.at(a, t), this.at(b, t), this.at(c, t)];
    const [ux, uy, vx, vy] = [p.x - q.x, p.y - q.y, r.x - q.x, r.y - q.y];
    return deg(Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1)))));
  }
  knee = (who: 'main' | 'other', t: number) => this.angle(`${who}.hip`, `${who}.knee`, `${who}.ankle`, t);
  elbow = (who: 'main' | 'other', t: number) => this.angle(`${who}.shoulder`, `${who}.elbow`, `${who}.wrist`, t);
  /** Upper body against upright: above 0 = leaning back. */
  leanBack(t: number): number {
    const [s, h] = [this.mid('shoulder', t), this.mid('hip', t)];
    return deg(Math.atan2(h.x - s.x, s.y - h.y));
  }
  /** Metres per second. */
  speed(j: Joint, t: number): number {
    const d = Math.max(1 / this.fps, 0.012);
    const [t0, t1] = [Math.max(this.start, t - d), Math.min(this.end, t + d)];
    const [a, b] = [this.at(j, t0), this.at(j, t1)];
    return Math.hypot(b.x - a.x, b.y - a.y) / (t1 - t0 || 1);
  }

  /** The picture between two times where something is largest. Pictures where it can't be seen don't count. */
  most(value: (t: number) => number, from: number, to: number): { t: number; value: number } | undefined {
    let best: { t: number; value: number } | undefined;
    for (const t of this.times) {
      if (t < from - 1e-6 || t > to + 1e-6) continue;
      try { const x = value(t); if (!best || x > best.value) best = { t, value: x }; } catch (e) { if (!(e instanceof Unseen)) throw e; }
    }
    return best;
  }
  least(value: (t: number) => number, from: number, to: number) {
    const r = this.most((t) => -value(t), from, to);
    return r && { t: r.t, value: -r.value };
  }
  /** Height of the higher hand. One hidden behind the body doesn't count. */
  topHand(t: number): number {
    const seen = (['main', 'other'] as const).flatMap((who) => { try { return [this.at(`${who}.wrist`, t).y]; } catch (e) { if (e instanceof Unseen) return []; throw e; } });
    if (!seen.length) throw new Unseen('wrist');
    return Math.max(...seen);
  }
  /** Both feet are off the ground. Small hops and raised heels don't count. */
  inAir = (t: number) => Math.min(this.at('main.toe', t).y, this.at('other.toe', t).y) > 0.045 * this.height;
  /** The last picture on the ground before a jump that is under way at `air`. */
  takeoff = (air: number, back: number) => this.times.findLast((t) => t < air && t >= air - back && !this.inAir(t));
  /** The first picture on the ground after it. */
  landing = (air: number, on: number) => this.times.find((t) => t > air && t <= air + on && !this.inAir(t));
  /** Straight arm from shoulder to hand: 0 = down, 90 = forward, below 0 = behind the body. */
  armAngle(who: 'main' | 'other', t: number): number {
    const [s, h] = [this.at(`${who}.shoulder`, t), this.at(`${who}.wrist`, t)];
    return deg(Math.atan2(h.x - s.x, s.y - h.y));
  }

  /** Going back from a time: the first picture from which a foot stands still until then. */
  planted(who: 'main' | 'other', until: number, back: number): number | undefined {
    const still = (t: number) => this.speed(`${who}.ankle`, t) < 1.6;
    let first: number | undefined;
    for (const t of this.times.filter((x) => x <= until && x >= until - back).reverse()) {
      try { if (still(t)) first = t; else if (first !== undefined || until - t > 0.12) break; } catch { break; }
    }
    return first;
  }
}
