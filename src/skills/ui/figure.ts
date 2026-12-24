// The drawn demo: a few poses per technique, and everything between them is calculated. Lengths are parts of
// body height, x forward, y up. The tests also feed these poses to the analysis, so demo and scoring agree.
import type { Limb } from '../types';

/** Angles in degrees. Limbs: 0 = straight down, above 0 = forward. The second number bends knee or elbow. */
export interface Pose {
  /** Seconds before (below 0) or after the hit. */
  t: number;
  /** The foot that stands, and where its ankle is. */
  on: 'main' | 'other';
  foot: number;
  /** Heel off the ground. */
  lift?: number;
  /** In the air: where the hip is. Then no foot stands, and `on` and `foot` don't count. */
  air?: [number, number];
  back: number;
  main: [number, number];
  other: [number, number];
  mainArm: [number, number];
  otherArm: [number, number];
  ball: [number, number];
}
export interface Pt { x: number; y: number }
export type Body = Record<'nose' | `${'main' | 'other'}.${Limb}`, Pt> & { ball: Pt };

const S = { shank: 0.246, thigh: 0.245, trunk: 0.288, upper: 0.186, fore: 0.17, ankle: 0.039 };
const go = (p: Pt, angle: number, length: number): Pt => ({ x: p.x + length * Math.sin((angle * Math.PI) / 180), y: p.y - length * Math.cos((angle * Math.PI) / 180) });

type Free = Omit<Pose, 't' | 'on' | 'foot'>;
const hipOf = (p: Free, on: Pose['on'], foot: number): Pt => {
  const [thigh, bend] = p[on];
  const knee = go({ x: foot, y: S.ankle + (p.lift ?? 0) }, thigh - bend, -S.shank);
  return go(knee, thigh, -S.thigh);
};

function build(p: Free, hip: Pt, on?: Pose['on']): Body {
  const neck = go(hip, 180 + p.back, S.trunk);
  const leg = (who: 'main' | 'other') => {
    const [thigh, bend] = p[who];
    const knee = go(hip, thigh, S.thigh);
    const ankle = go(knee, thigh - bend, S.shank);
    // A standing foot is flat, a swinging one points its toes.
    const pitch = who === on ? -(p.lift ?? 0) * 400 : thigh - bend - 25;
    const along = (d: number): Pt => ({ x: ankle.x + d * Math.cos((pitch * Math.PI) / 180) + 0.025 * Math.sin((pitch * Math.PI) / 180), y: Math.max(0.01, ankle.y + d * Math.sin((pitch * Math.PI) / 180) - 0.025 * Math.cos((pitch * Math.PI) / 180)) });
    return { hip, knee, ankle, heel: along(-0.035), toe: along(0.105) };
  };
  const arm = (who: 'mainArm' | 'otherArm') => {
    const elbow = go(neck, p[who][0], S.upper);
    return { shoulder: neck, elbow, wrist: go(elbow, p[who][0] + p[who][1], S.fore) };
  };
  const side = (who: 'main' | 'other') => Object.fromEntries(Object.entries({ ...leg(who), ...arm(`${who}Arm`) }).map(([k, v]) => [`${who}.${k}`, v]));
  const head = go(neck, 180 + p.back * 0.6, 0.115);
  return { nose: { x: head.x + 0.035, y: head.y }, ...side('main'), ...side('other'), ball: { x: p.ball[0], y: p.ball[1] } } as Body;
}

/** The body at a time between the first and the last pose. */
export function bodyAt(poses: Pose[], t: number): Body {
  const n = poses.length;
  const time = Math.min(poses[n - 1].t, Math.max(poses[0].t, t));
  let i = 0;
  while (i < n - 2 && poses[i + 1].t < time) i++;
  const [a, b] = [poses[i], poses[i + 1]];
  const f = (time - a.t) / (b.t - a.t);
  const [before, after] = [poses[Math.max(0, i - 1)], poses[Math.min(n - 1, i + 2)]];
  // Smooth curve through the poses.
  const curve = (get: (p: Pose) => number) => {
    const [y0, y1, y2, y3] = [get(before), get(a), get(b), get(after)];
    const h = b.t - a.t;
    const m1 = before === a ? (y2 - y1) / h : (y2 - y0) / (b.t - before.t);
    const m2 = after === b ? (y2 - y1) / h : (y3 - y1) / (after.t - a.t);
    const [f2, f3] = [f * f, f * f * f];
    return (2 * f3 - 3 * f2 + 1) * y1 + (f3 - 2 * f2 + f) * h * m1 + (3 * f2 - 2 * f3) * y2 + (f3 - f2) * h * m2;
  };
  const pair = (k: 'main' | 'other' | 'mainArm' | 'otherArm'): [number, number] => [curve((p) => p[k][0]), curve((p) => p[k][1])];
  const free: Free = {
    back: curve((p) => p.back), lift: Math.max(0, curve((p) => p.lift ?? 0)),
    main: pair('main'), other: pair('other'), mainArm: pair('mainArm'), otherArm: pair('otherArm'),
    ball: [a.ball[0] + (b.ball[0] - a.ball[0]) * f, a.ball[1] + (b.ball[1] - a.ball[1]) * f],
  };
  if (a.air || b.air) {
    // The hip flies on a curve; only a foot that stands in both poses is flat.
    const hip = (p: Pose): Pt => (p.air ? { x: p.air[0], y: p.air[1] } : hipOf(p, p.on, p.foot));
    return build(free, { x: curve((p) => hip(p).x), y: curve((p) => hip(p).y) });
  }
  if (a.on === b.on && a.foot === b.foot) return build(free, hipOf(free, a.on, a.foot), a.on);
  const [h1, h2] = [hipOf(a, a.on, a.foot), hipOf(b, b.on, b.foot)];
  return build(free, { x: h1.x + (h2.x - h1.x) * f, y: h1.y + (h2.y - h1.y) * f });
}
