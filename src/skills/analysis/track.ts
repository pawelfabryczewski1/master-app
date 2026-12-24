// Body points of a clip, as they are stored, and the first repairs on them. No browser code: tested in Node.
import type { Limb } from '../types';

/** Places of the points in a stored frame. MediaPipe's numbers for them are in MODEL_POINTS. */
export const LIMBS: Limb[] = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'heel', 'toe'];
/** nose, then left and right of each limb. */
export const MODEL_POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
export const POINTS = MODEL_POINTS.length;
export const pointOf = (limb: Limb, side: 'left' | 'right') => 1 + LIMBS.indexOf(limb) * 2 + (side === 'left' ? 0 : 1);
/** Lines between the points, for drawing. */
export const BONES: [number, number][] = [
  ...(['left', 'right'] as const).flatMap((s): [number, number][] => [
    [pointOf('shoulder', s), pointOf('elbow', s)], [pointOf('elbow', s), pointOf('wrist', s)],
    [pointOf('shoulder', s), pointOf('hip', s)], [pointOf('hip', s), pointOf('knee', s)],
    [pointOf('knee', s), pointOf('ankle', s)], [pointOf('ankle', s), pointOf('heel', s)], [pointOf('heel', s), pointOf('toe', s)],
  ]),
  [pointOf('shoulder', 'left'), pointOf('shoulder', 'right')], [pointOf('hip', 'left'), pointOf('hip', 'right')],
];

/** x and y are parts of the picture (0 to 1), v is how sure the model is. Kept as whole numbers to save room. */
export interface Frame { t: number; p: number[] | null }
export interface Track { width: number; height: number; fps: number; frames: Frame[] }

const XY = 10_000;
export const pack = (points: { x: number; y: number; visibility?: number }[]): number[] =>
  MODEL_POINTS.flatMap((i) => [Math.round(points[i].x * XY), Math.round(points[i].y * XY), Math.round((points[i].visibility ?? 1) * 100)]);
export const point = (p: number[], i: number) => ({ x: p[i * 3] / XY, y: p[i * 3 + 1] / XY, v: p[i * 3 + 2] / 100 });

const LEGS: Limb[] = ['hip', 'knee', 'ankle', 'heel', 'toe'];
const swapLegs = (p: number[]): number[] => {
  const out = [...p];
  for (const l of LEGS) for (let k = 0; k < 3; k++) {
    const a = pointOf(l, 'left') * 3 + k; const b = pointOf(l, 'right') * 3 + k;
    [out[a], out[b]] = [p[b], p[a]];
  }
  return out;
};

/** Seen from the side, the model sometimes takes one leg for the other for a few pictures. The legs then jump, so the smaller movement wins. */
export function untangle(frames: Frame[]): Frame[] {
  let one: number[] | null = null;
  let two: number[] | null = null;
  return frames.map((f) => {
    if (!f.p) { one = two = null; return f; }
    let p = f.p;
    if (one) {
      const last: number[] = one;
      // Where each point would be if it kept its speed.
      const next = two ? last.map((v, i) => 2 * v - two![i]) : last;
      const cost = (q: number[]) => LEGS.slice(1).reduce((sum, l) => sum + (['left', 'right'] as const).reduce((s, side) => {
        const i = pointOf(l, side) * 3;
        return s + Math.hypot(q[i] - next[i], q[i + 1] - next[i + 1]);
      }, 0), 0);
      const other = swapLegs(p);
      if (cost(other) < cost(p) * 0.6) p = other;
    }
    two = one; one = p;
    return p === f.p ? f : { ...f, p };
  });
}
