import { describe, expect, it } from 'vitest';
import { findFlight, type FlightOptions, type Seen } from '../src/skills/analysis/ball';
import { sum, type CheckResult } from '../src/skills/analysis/score';

const METRE = 220;
const options: FlightOptions = { metre: METRE, direction: 1, diameterCm: 21, hand: () => ({ x: 500, y: 470 }), mark: 1.05, width: 1920, height: 1080 };
/** A ball that is tossed, hit at 1 second and flies off, seen 30 times a second. */
function clip(speed: number, angle: number, o: { shake?: number; gaps?: number[]; dir?: 1 | -1; stray?: boolean } = {}): Seen[] {
  const { shake = 0, gaps = [], dir = 1, stray = false } = o;
  const [vx, vy] = [speed * Math.cos((angle * Math.PI) / 180), speed * Math.sin((angle * Math.PI) / 180)];
  const list: Seen[] = [];
  for (let i = -5; i <= 10; i++) {
    if (gaps.includes(i)) continue;
    const d = i / 30 + 0.005;
    const [mx, my] = d <= 0 ? [0, 0.5 * 9.81 * (0.03 - d) ** 2] : [vx * d, vy * d - 0.5 * 9.81 * d * d];
    const s = (i % 2 ? 1 : -1) * shake;
    list.push({ t: 1 + d, x: 520 + dir * mx * METRE + s, y: 440 - my * METRE - s, size: 44, score: 0.6 });
    if (stray) list.push({ t: 1 + d, x: 900, y: 800, size: 40, score: 0.9 });
  }
  return list;
}
const speedOf = (f: NonNullable<ReturnType<typeof findFlight>>) => Math.hypot((f.b!.x - f.a!.x) * 1920, (f.b!.y - f.a!.y) * 1080) / METRE / (f.b!.t - f.a!.t);

describe('finding the ball', () => {
  it.each([[6, 30], [10, 35], [18, 10], [28, 5]])('%i m/s at %i degrees', (speed, angle) => {
    const f = findFlight(clip(speed, angle, { shake: 2, stray: true }), options)!;
    expect(Math.abs(f.hit - 1)).toBeLessThan(0.04);
    expect(Math.abs(speedOf(f) / speed - 1)).toBeLessThan(0.15);
  });
  it('when it is not seen in some pictures', () => { expect(Math.abs(findFlight(clip(10, 30, { gaps: [0, 1, 4] }), options)!.hit - 1)).toBeLessThan(0.05); });
  it('in slow motion and towards the left', () => {
    const slow = clip(12, 20).map((s) => ({ ...s, t: s.t * 4 }));
    expect(findFlight(slow, { ...options, mark: 4.2, slow: 4 })!.hit / 4).toBeCloseTo(1, 1);
    expect(findFlight(clip(12, 20, { dir: -1 }), { ...options, direction: -1 })).toBeDefined();
  });
  it('gives nothing rather than something wrong', () => {
    const c = clip(10, 30);
    expect(findFlight(c.filter((s) => s.t < 1), options)).toBeUndefined();
    expect(findFlight(clip(10, 30, { dir: -1 }), options)).toBeUndefined();
    expect(findFlight(c.map((s) => ({ ...s, size: 200 })), options)).toBeUndefined();
    expect(findFlight(c, { ...options, hand: () => ({ x: 1500, y: 900 }) })).toBeUndefined();
    // The head of a runner.
    expect(findFlight(c, { ...options, hips: (t) => ({ x: 480 + 10 * 0.87 * METRE * (t - 1), y: 600 }) })).toBeUndefined();
    expect(findFlight(c, { ...options, head: (t) => c.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)) })).toBeUndefined();
    expect(findFlight([], options)).toBeUndefined();
  });
});

describe('one bad fault', () => {
  const parts = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, about: '' }));
  const all = (worst: number): CheckResult[] => parts.map((p, i) => ({ id: p.id, part: p.id, score: i ? 100 : worst, side: 'ok', weight: 1 }));
  it('is not averaged away', () => {
    expect(sum({ parts }, all(100)).total).toBe(100);
    expect(sum({ parts }, all(80)).total).toBe(88);
    expect(sum({ parts }, all(0)).total).toBe(40);
  });
});
