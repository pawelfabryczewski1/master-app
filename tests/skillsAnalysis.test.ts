import { describe, expect, it } from 'vitest';
import { MODEL_POINTS, pack, untangle, LIMBS, type Track } from '../src/skills/analysis/track';
import { Motion } from '../src/skills/analysis/motion';
import { locateHit } from '../src/skills/analysis/locate';
import { analyse, carry, points, type Judge } from '../src/skills/analysis/score';
import { SPORTS, packProblems } from '../src/skills/packs';
import { floatServe } from '../src/skills/packs/floatServe';
import { forearmPass } from '../src/skills/packs/forearmPass';
import { goalKick } from '../src/skills/packs/goalKick';
import { jumpServe } from '../src/skills/packs/jumpServe';
import { overheadSet } from '../src/skills/packs/overheadSet';
import { spike } from '../src/skills/packs/spike';
import type { Technique } from '../src/skills/types';
import { bodyAt, type Pose } from '../src/skills/ui/figure';

const [W, H, PX] = [1920, 1080, 420];
interface Film { fps?: number; side?: 'left' | 'right'; mirrored?: boolean; noise?: number; change?: (p: Pose) => Pose; from?: number; to?: number; slow?: number; size?: number }
/** Films the drawn figure of a pack, as the model would see it. The hit is at `mark` seconds. */
function film(tech: Technique, o: Film = {}): { track: Track; mark: number; at: (x: number, y: number) => { x: number; y: number } } {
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
const judge = (tech: Technique, o: Film = {}, more: Partial<Judge> = {}) => {
  const f = film(tech, o);
  return analyse(tech, f.track, { heightCm: 180, side: o.side ?? 'right', mark: f.mark, aim: tech.aims?.[0].id, slow: o.slow, ...more });
};
const check = (a: ReturnType<typeof analyse>, id: string) => a.checks.find((c) => c.id === id);

describe('packs', () => {
  it('are complete', () => { expect(packProblems(SPORTS)).toEqual([]); });
});

describe.each([['goal kick', goalKick], ['float serve', floatServe], ['jump serve', jumpServe], ['spike', spike], ['set', overheadSet], ['forearm pass', forearmPass]] as const)('analysis of the %s', (_n, tech) => {
  it('gives the drawn demo a strong score in every part', () => {
    const a = judge(tech, { noise: 1.5 });
    expect(a.problem).toBeUndefined();
    expect(a.checks.filter((c) => c.score < 85).map((c) => `${c.id} ${c.value?.toFixed(1)}`)).toEqual([]);
    expect(Object.keys(a.parts)).toEqual(tech.parts.map((p) => p.id));
    expect(a.total).toBeGreaterThanOrEqual(95);
  });
  // A calm movement has no peak to look for: there the mark itself counts.
  it.skipIf(tech.motion!.hitBy === 'mark')('finds the hit although the mark is a little off', () => {
    const a = judge(tech, { noise: 1.5 }, { mark: -tech.demo![0].t + 0.1 });
    expect(Math.abs(a.moments.hit + tech.demo![0].t)).toBeLessThan(0.05);
  });
  it.skipIf(tech.motion!.hitBy === 'mark')('finds the hit in the whole clip, wherever the mark is, with few pictures', () => {
    for (const slow of [1, 4]) {
      const f = film(tech, { fps: 20, noise: 1.5, slow });
      const end = f.track.frames.at(-1)!.t;
      for (const mark of [0, end / 2, end]) {
        const hit = locateHit(tech, f.track, { heightCm: 180, side: 'right', slow, mark })!;
        expect(Math.abs(hit - f.mark) / slow, `mark ${mark}`).toBeLessThan(0.2);
      }
    }
  });
  it('finds no hit in another movement', () => {
    const f = film(tech === goalKick ? floatServe : goalKick);
    expect(locateHit(tech, f.track, { heightCm: 180, side: 'right', mark: f.mark })).toBeUndefined();
  });
  it('measures the same from the other side, for left-handers, and in slow motion', () => {
    const a = judge(tech);
    for (const o of [{ mirrored: true }, { side: 'left' as const }, { fps: 240, slow: 8 }]) {
      for (const c of judge(tech, o).checks) expect(Math.abs(c.value! - check(a, c.id)!.value!), `${c.id} ${JSON.stringify(o)}`).toBeLessThan(Math.max(4, Math.abs(c.value!) * 0.12));
    }
  });
  it('refuses clips it can not trust', () => {
    const f = film(tech);
    const o: Judge = { heightCm: 180, side: 'right', mark: f.mark };
    expect(analyse(tech, { ...f.track, frames: f.track.frames.map((x) => ({ ...x, p: null })) }, o).problem).toBe('noBody');
    expect(analyse(tech, { ...f.track, frames: f.track.frames.map((x, i) => (i % 2 ? { ...x, p: null } : x)) }, o).problem).toBe('lost');
    expect(judge(tech, { size: 0.3 }).problem).toBe('small');
    const still = f.track.frames[0].p;
    expect(analyse(tech, { ...f.track, frames: f.track.frames.map((x) => ({ ...x, p: still })) }, o).problem).toBe('slow');
  });
  it('gives no score to another movement', () => {
    const f = film(tech === goalKick ? floatServe : goalKick);
    const a = analyse(tech, f.track, { heightCm: 180, side: 'right', mark: f.mark });
    expect(['other', 'slow']).toContain(a.problem);
    expect(a.total).toBeUndefined();
  });
});

describe('mistakes are found', () => {
  const kick = (change: (p: Pose) => Pose) => judge(goalKick, { change });
  it('goal kick: stiff standing leg, leaning over the ball, short finish', () => {
    expect(check(kick((p) => (p.t > -0.2 && p.t < 0.3 ? { ...p, other: [0, 2] } : p)), 'support')).toMatchObject({ side: 'high' });
    expect(check(kick((p) => ({ ...p, back: p.back - 25 })), 'lean')).toMatchObject({ side: 'low' });
    const short = kick((p) => (p.t > 0 && p.t < 0.5 ? { ...p, main: [35, 45] } : p));
    expect(short.focus).toBe('finish');
  });
  it('float serve: low elbow and bent arm', () => {
    const drop = judge(floatServe, { change: (p) => (p.t > -0.5 && p.t < -0.05 ? { ...p, mainArm: [310, -100] } : p) });
    expect(check(drop, 'elbow')).toMatchObject({ side: 'low' });
    const bent = judge(floatServe, { change: (p) => (p.t > -0.2 && p.t < 0.3 ? { ...p, mainArm: [190, -70] } : p) });
    expect(check(bent, 'long')).toMatchObject({ side: 'low' });
  });
  it('leaves out foot speed in normal video and says why', () => {
    const a = judge(goalKick, { fps: 30 });
    expect(a.missed).toContainEqual({ id: 'foot', why: 'fps' });
    expect(a.hint).toBe('fps');
    expect(a.total).toBeGreaterThan(80);
  });
});

describe('volleyball', () => {
  const pose = (from: number, to: number, x: Partial<Pose>) => (p: Pose): Pose => (p.t > from && p.t < to ? { ...p, ...x } : p);
  it('tells its techniques apart', () => {
    for (const [tech, other] of [[jumpServe, floatServe], [spike, floatServe], [spike, overheadSet], [overheadSet, floatServe], [overheadSet, forearmPass], [forearmPass, overheadSet], [floatServe, forearmPass]]) {
      const f = film(other);
      expect(['other', 'slow'], `${other.id} as ${tech.id}`).toContain(analyse(tech, f.track, { heightCm: 180, side: 'right', mark: f.mark }).problem);
    }
  });
  it('finds take-off and landing, and measures the jump', () => {
    const a = judge(spike);
    expect(a.moments.takeoff - a.moments.hit).toBeCloseTo(-0.3, 1);
    expect(a.moments.landing - a.moments.hit).toBeCloseTo(0.3, 1);
    expect(check(a, 'height')!.value).toBeGreaterThan(20); expect(check(a, 'height')!.value).toBeLessThan(28);
  });
  it('spike: arms not swung back, stiff landing, low elbow', () => {
    const arms = judge(spike, { change: pose(-0.9, -0.4, { mainArm: [10, 20], otherArm: [10, 20] }) });
    expect(check(arms, 'back')).toMatchObject({ side: 'low' });
    const stiff = judge(spike, { change: pose(0.3, 1, { main: [2, 4], other: [6, 4] }) });
    expect(check(stiff, 'soft')).toMatchObject({ side: 'high' });
    expect(stiff.focus).toBe('landing');
    expect(check(judge(spike, { change: pose(-0.25, -0.05, { mainArm: [310, -100] }) }), 'elbow')).toMatchObject({ side: 'low' });
  });
  it('jump serve: a rushed toss', () => {
    // Everything before the run-up happens too late.
    const a = judge(jumpServe, { change: (p) => (p.t < -1.1 ? { ...p, mainArm: [10, 10] } : p.t < -0.7 ? { ...p, mainArm: [115, 5] } : p) });
    expect(check(a, 'rhythm')).toMatchObject({ side: 'low' });
  });
  it('jump serve: finds the toss although the far hand is hidden', () => {
    const f = film(jumpServe);
    // Hitting with the right hand, so the left wrist is the far one.
    const v = 3 * 5 + 2;
    const frames = f.track.frames.map((x) => ({ ...x, p: x.p!.map((n, i) => (i === v ? 0 : n)) }));
    const a = analyse(jumpServe, { ...f.track, frames }, { heightCm: 180, side: 'right', mark: f.mark });
    expect(check(a, 'release')).toMatchObject({ side: 'ok' });
    expect(a.missed).toContainEqual({ id: 'front-arm', why: 'unseen' });
  });
  it('spike: an arm that is high early is not taken for the hit', () => {
    const a = judge(spike, { change: pose(-0.25, -0.15, { mainArm: [180, 0] }) }, { mark: 1.5 - 0.05 });
    expect(Math.abs(a.moments.hit - 1.5)).toBeLessThan(0.05);
  });
  it('set: straight legs, arms that stop early', () => {
    expect(check(judge(overheadSet, { change: (p) => ({ ...p, main: [2, 5], other: [6, 5] }) }), 'dip')).toMatchObject({ side: 'high' });
    expect(check(judge(overheadSet, { change: pose(0.05, 1, { mainArm: [130, 60], otherArm: [130, 60] }) }), 'reach')).toMatchObject({ side: 'low' });
  });
  it('forearm pass: bent elbows, swinging arms', () => {
    expect(check(judge(forearmPass, { change: (p) => ({ ...p, mainArm: [p.mainArm[0], 55], otherArm: [p.otherArm[0], 55] }) }), 'straight')).toMatchObject({ side: 'low' });
    const swing = judge(forearmPass, { change: pose(0.1, 1, { mainArm: [140, 5], otherArm: [140, 5] }) });
    expect(check(swing, 'swing')).toMatchObject({ side: 'high' });
    expect(swing.focus).toBe('finish');
  });
});

describe('numbers', () => {
  it('score falls evenly between the good range and the limit', () => {
    expect([10, 20, 15, 5, 0, 25, 30, 99].map((v) => points(v, [10, 20], [0, 30]))).toEqual([100, 100, 100, 50, 0, 50, 0, 0]);
  });
  it('ball speed, angle and flight come from two marks', () => {
    const f = film(goalKick);
    const v = 25; const angle = 35; const dt = 0.05;
    const at = (t: number) => ({ ...f.at((v * t * Math.cos((angle * Math.PI) / 180)) / 1.8, 0.06 + (v * t * Math.sin((angle * Math.PI) / 180) - 0.5 * 9.81 * t * t) / 1.8), t: f.mark + t });
    const a = judge(goalKick, {}, { ball: { rest: f.at(0, 0.06), a: at(0.01), b: at(0.01 + dt) } });
    expect(a.ball!.speed).toBeGreaterThan(23); expect(a.ball!.speed).toBeLessThan(27);
    expect(a.ball!.angle).toBeCloseTo(angle, 0);
    expect(a.ball!.carry).toBeGreaterThan(35); expect(a.ball!.carry).toBeLessThan(60);
    expect(check(a, 'beside')).toMatchObject({ side: 'ok' });
  });
  it('air drag shortens the flight', () => {
    const vacuum = (28 ** 2 * Math.sin((2 * 35 * Math.PI) / 180)) / 9.81;
    expect(carry(28, 35, 0.22, 0.43)).toBeLessThan(vacuum * 0.85);
    expect(carry(28, -2, 0.22, 0.43)).toBe(0);
  });
  it('repairs pictures where left and right legs are swapped', () => {
    const f = film(goalKick).track.frames;
    const bad = f.map((x, i) => {
      if (i < 40 || i > 44) return x;
      const p = [...x.p!];
      for (let k = 4; k <= 8; k++) for (let c = 0; c < 3; c++) { const l = (k * 2 - 1) * 3 + c; [p[l], p[l + 3]] = [p[l + 3], p[l]]; }
      return { ...x, p };
    });
    expect(untangle(bad)).toEqual(f);
  });
  it('answers count, also without any video', () => {
    const a = analyse(goalKick, undefined, { heightCm: 180, side: 'right', mark: 0, answers: { same: 'yes', point: 'no', clean: 'partly', through: 'yes' } });
    expect(a).toMatchObject({ focus: 'plant', parts: { runup: 100, plant: 25, contact: 60, finish: 100 } });
    expect(a.total).toBeDefined();
  });
  it('knows its distances', () => {
    const f = film(goalKick);
    const m = new Motion(f.track, { heightCm: 180, side: 'right', forward: 'travel' });
    expect(m.size * H).toBeGreaterThan(PX * 0.93); expect(m.size * H).toBeLessThan(PX * 1.07);
    expect(m.direction).toBe(1);
  });
});
