// Films the drawn figure of a pack, as the body tracking would see it.
import { LIMBS, MODEL_POINTS, pack, type Track } from '../../src/skills/analysis/track';
import type { Technique } from '../../src/skills/types';
import { bodyAt, type Pose } from '../../src/skills/ui/figure';

export const [W, H, PX] = [1920, 1080, 420];
export interface Film { fps?: number; side?: 'left' | 'right'; mirrored?: boolean; noise?: number; change?: (p: Pose) => Pose; from?: number; to?: number; slow?: number; size?: number }
/** Films the drawn figure of a pack, as the model would see it. The hit is at `mark` seconds. */
export function film(tech: Technique, o: Film = {}): { track: Track; mark: number; at: (x: number, y: number) => { x: number; y: number } } {
  const { fps = 60, side = 'right', mirrored = false, noise = 0, change = (p) => p, slow = 1, size = 1 } = o;
  const poses = tech.demo!.map(change);
  const from = o.from ?? poses[0].t; const to = o.to ?? 0.6;
  let seed = 7;
  const shake = () => { seed = (seed * 16807) % 2147483647; return ((seed / 2147483647) - 0.5) * 2 * noise; };
  const at = (x: number, y: number) => ({ x: (W * 0.72 + x * PX * size) / W, y: (H * 0.9 - y * PX * size) / H });
  const place = (p: { x: number; y: number }) => { const q = at(p.x, p.y); return { x: (mirrored ? 1 - q.x : q.x) + shake() / W, y: q.y + shake() / H, visibility: 0.9 }; };
  const frames = [];
  for (let i = 0; i / fps <= to - from; i++) {
    const b = bodyAt(poses, from + i / fps);
    const all = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
    all[0] = place(b.nose);
    LIMBS.forEach((l, k) => {
      const [left, right] = [MODEL_POINTS[1 + k * 2], MODEL_POINTS[2 + k * 2]];
      all[side === 'left' ? left : right] = place(b[`main.${l}`]);
      all[side === 'left' ? right : left] = place(b[`other.${l}`]);
    });
    frames.push({ t: (i / fps) * slow, p: pack(all) });
  }
  return { track: { width: W, height: H, fps: fps / slow, frames }, mark: -from * slow, at };
}
