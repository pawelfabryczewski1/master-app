// The way of the ball after the hit, from places where something ball-like was seen. Pure sums, no browser.
import type { BallMarks } from './score';
import type { Vec } from './motion';

/** Something that looks like a ball: middle and width in pixels of the video. */
export interface Seen extends Vec { t: number; size: number; score: number }
export interface FlightOptions {
  /** Pixels for one metre at the person. */
  metre: number;
  /** Which way the person plays: 1 = right. */
  direction: 1 | -1;
  diameterCm: number;
  /** The hitting hand or foot, in pixels. */
  hand: (t: number) => Vec | undefined;
  /** A head is round too, and moves with a runner. */
  head?: (t: number) => Vec | undefined;
  hips?: (t: number) => Vec | undefined;
  mark: number;
  /** 4 = plays four times slower than it was. */
  slow?: number;
  width: number; height: number;
}

const G = 9.81;
/** Metres per second. A toss goes hardly forward; nothing flies faster than the second. */
const FORWARD = 2.5;
const FASTEST = 50;
/** Longest way from wrist or toe to the middle of the ball, in metres. */
const REACH = 0.6;
/** From the nose to the edge of the head, and the longest time between mark and hit. */
const HEAD = 0.17;
const LATE = 0.3;

/** Finds the hit and the flight: a line bent by gravity that starts at the hand. Undefined when nothing fits. */
export function findFlight(seen: Seen[], o: FlightOptions): (BallMarks & { hit: number }) | undefined {
  const slow = o.slow ?? 1;
  const size = (o.diameterCm / 100) * o.metre;
  // Real seconds from here on.
  const isHead = (s: Seen) => { const q = o.head?.(s.t); return !!q && Math.hypot(s.x - q.x, s.y - q.y) < HEAD * o.metre; };
  const balls = seen.filter((s) => s.size > size * 0.5 && s.size < size * 1.9 && !isHead(s)).map((s) => ({ ...s, t: s.t / slow })).sort((a, b) => a.t - b.t);
  const fall = 0.5 * G * o.metre;
  const near = Math.max(8, size * 0.6);
  type Path = { t0: number; x: number; y: number; vx: number; vy: number };
  const at = (p: Path, t: number): Vec => { const d = t - p.t0; return { x: p.x + p.vx * d, y: p.y + p.vy * d + fall * d * d }; };
  let best: { path: Path; on: typeof balls; hit: number; worth: number } | undefined;

  for (const a of balls) {
    for (const b of balls) {
      const d = b.t - a.t;
      if (d < 0.025 || d > 0.2) continue;
      const path: Path = { t0: a.t, x: a.x, y: a.y, vx: (b.x - a.x) / d, vy: (b.y - a.y) / d - fall * d };
      const [h, k] = [o.hips?.(a.t * slow), o.hips?.(b.t * slow)];
      // Away from the person, not along with a run-up.
      const forward = ((path.vx - (h && k ? (k.x - h.x) / d : 0)) * o.direction) / o.metre;
      if (forward < FORWARD || Math.hypot(path.vx, path.vy) / o.metre > FASTEST) continue;
      // The best one in each picture, without a hole in the flight.
      const on: typeof balls = [];
      for (const s of balls) {
        const q = at(path, s.t);
        if (s.t < a.t || Math.hypot(s.x - q.x, s.y - q.y) > near) continue;
        const last = on.at(-1);
        if (last && last.t === s.t) { if (s.score > last.score) on[on.length - 1] = s; } else on.push(s);
      }
      if (on.length < 3) continue;
      // Backwards to the hand: there it was hit.
      let hit: number | undefined;
      let least = REACH * o.metre;
      for (let t = a.t; t >= a.t - 0.15; t -= 0.005) {
        const hand = o.hand(t * slow);
        const q = at(path, t);
        const away = hand ? Math.hypot(q.x - hand.x, q.y - hand.y) : Infinity;
        if (away < least) { least = away; hit = t; }
      }
      if (hit === undefined || Math.abs(hit - o.mark / slow) > LATE) continue;
      const worth = on.length + on.reduce((s, x) => s + x.score, 0) / on.length;
      if (!best || worth > best.worth) best = { path, on, hit, worth };
    }
  }
  if (!best) return undefined;

  // The path that fits all pictures best (least squares; gravity is known).
  const { on } = best;
  const mean = (f: (s: Seen) => number) => on.reduce((s, x) => s + f(x), 0) / on.length;
  const t0 = mean((s) => s.t);
  const spread = mean((s) => (s.t - t0) ** 2);
  const y = (s: Seen) => s.y - fall * (s.t - t0) ** 2;
  const path: Path = { t0, x: mean((s) => s.x), y: mean(y), vx: mean((s) => (s.t - t0) * s.x) / spread, vy: mean((s) => (s.t - t0) * y(s)) / spread };
  const mark = (t: number) => { const q = at(path, t); return { x: q.x / o.width, y: q.y / o.height, t: t * slow }; };
  // The hit is where this path leaves the place of the ball before it: more exact than the hand, which moves along.
  const before = balls.findLast((s) => s.t < on[0].t && s.t > on[0].t - 0.2 && !on.includes(s));
  let hit = best.hit;
  if (before) {
    let least = Infinity;
    for (let t = before.t; t <= on[0].t + 1e-6; t += 0.005) { const q = at(path, t); const away = Math.hypot(q.x - before.x, q.y - before.y); if (away < least) { least = away; hit = t; } }
  }
  return { a: mark(on[0].t), b: mark(on.at(-1)!.t), hit: hit * slow };
}
