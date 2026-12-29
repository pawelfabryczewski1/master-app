// Several people in the picture: boxes around them, and following one of them. No browser code: tested in Node.
import type { Box } from './camera';
import { MODEL_POINTS, POINTS, point } from './track';

export type { Box };

/** Around all points that can be seen. */
export function boxOf(p: number[]): Box | undefined {
  const seen = Array.from({ length: POINTS }, (_, i) => point(p, i)).filter((q) => q.v > 0.3);
  if (seen.length < 6) return undefined;
  const [xs, ys] = [seen.map((q) => q.x), seen.map((q) => q.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export const sureness = (p: number[]) => Array.from({ length: POINTS }, (_, i) => point(p, i).v).reduce((a, b) => a + b, 0) / MODEL_POINTS.length;

/** Points found in a piece of the picture, as parts of the whole picture. */
export const intoWhole = (p: number[], piece: Box): number[] => p.map((n, i) => (i % 3 === 0 ? Math.round((piece.x + (n / 1e4) * piece.w) * 1e4) : i % 3 === 1 ? Math.round((piece.y + (n / 1e4) * piece.h) * 1e4) : n));

const middle = (b: Box, ratio: number) => ({ x: (b.x + b.w / 2) * ratio, y: b.y + b.h / 2 });
const long = (b: Box, ratio: number) => Math.max(b.w * ratio, b.h);
/** 0 = the same place and size. `ratio`: width of the picture through its height. */
export function apart(a: Box, b: Box, ratio: number): number {
  const [p, q] = [middle(a, ratio), middle(b, ratio)];
  const [la, lb] = [long(a, ratio), long(b, ratio)];
  return Math.hypot(p.x - q.x, p.y - q.y) / Math.max(la, lb, 1e-6) + Math.abs(Math.log(Math.max(la, 1e-6) / Math.max(lb, 1e-6))) * 0.5;
}
/** The body that is most likely the one of the last picture. */
export function samePerson(bodies: number[][], last: Box, ratio: number, most = 0.45): number[] | undefined {
  const list = bodies.flatMap((p) => { const b = boxOf(p); return b ? [{ p, d: apart(b, last, ratio) }] : []; }).sort((a, b) => a.d - b.d);
  return list[0] && list[0].d < most ? list[0].p : undefined;
}
/** Each person once, the largest first. */
export function everyone(bodies: number[][], ratio: number): number[][] {
  const out: { p: number[]; b: Box }[] = [];
  // A closer look may cut someone off and squeeze the whole body into the rest, so the longer one wins. Its nose gives it away.
  const sameNose = (o: { p: number[]; b: Box }, p: number[]) => { const [m, n] = [point(o.p, 0), point(p, 0)]; return Math.hypot((m.x - n.x) * ratio, m.y - n.y) < long(o.b, ratio) * 0.15; };
  // Legs alone are sometimes taken for a small body. Someone far behind is much smaller than that.
  const partOf = (o: { b: Box }, b: Box) => {
    const [w, h] = [Math.min(o.b.x + o.b.w, b.x + b.w) - Math.max(o.b.x, b.x), Math.min(o.b.y + o.b.h, b.y + b.h) - Math.max(o.b.y, b.y)];
    return w > 0 && h > 0 && w * h > 0.8 * b.w * b.h && long(b, ratio) > 0.35 * long(o.b, ratio);
  };
  const list = bodies.flatMap((p) => { const b = boxOf(p); return b && sureness(p) > 0.45 ? [{ p, b, rank: sureness(p) * long(b, ratio) }] : []; }).sort((a, b) => b.rank - a.rank);
  for (const { p, b } of list) if (!out.some((o) => apart(o.b, b, ratio) < 0.35 || sameNose(o, p) || partOf(o, b))) out.push({ p, b });
  return out.sort((a, b) => long(b.b, ratio) - long(a.b, ratio)).map((o) => o.p);
}
/** A square piece of the picture around a body, with room to move. It may reach over the edge. */
export function pieceAround(b: Box, ratio: number, room = 1.8): Box {
  const side = Math.max(long(b, ratio) * room, 0.08);
  const m = middle(b, ratio);
  return { x: m.x / ratio - side / ratio / 2, y: m.y - side / 2, w: side / ratio, h: side };
}
