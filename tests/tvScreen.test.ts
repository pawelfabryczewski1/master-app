import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TV_DEFAULTS, cleanCode, clockSync, isCode, leftMs, newCode, planNow, readMessage, spentMs, type LinkMessage, type TvScene } from '../src/core/tv/protocol';
import { createPhoneLink, useTvLink } from '../src/core/tv/link/phone';
import { createReceiver, type TvState } from '../src/core/tv/link/receiver';
import type { Connect } from '../src/core/tv/link/transport';

const idle: TvScene = { mode: 'idle', display: TV_DEFAULTS, sound: false, beeps: 0 };
const NAMES = ['First', 'Second', 'Third'];
/** Part `i` of something that runs, 40 seconds each. */
const scene = (i: number, startedAt = 0, stoppedAt?: number): TvScene => ({
  ...idle, mode: 'run', heading: NAMES[i], timer: { startedAt, endsAt: startedAt + 40_000, stoppedAt }, paused: stoppedAt !== undefined,
  plan: { before: i * 40_000, now: 40_000, after: (2 - i) * 40_000 },
});

describe('reading a scene', () => {
  it('works out the time from the phone\'s clock, and stands still while paused', () => {
    expect(leftMs(scene(0, 5000).timer, 15_000)).toBe(30_000);
    expect(leftMs(scene(0, 5000).timer, 99_000)).toBe(0);
    expect(leftMs(scene(0, 5000, 10_000).timer, 99_000)).toBe(35_000);
    expect(leftMs({ startedAt: 0 }, 10)).toBeUndefined();
    expect(spentMs({ startedAt: 1000 }, 4000)).toBe(3000);
  });
  it('works out the position in the whole', () => {
    expect(planNow(scene(1, 0), 20_000)).toEqual({ done: 0.5, left: 60_000 });
    expect(planNow({ ...scene(1, 0), mode: 'finished' }, 0)).toEqual({ done: 1, left: 0 });
    expect(planNow(idle, 0)).toEqual({ done: 0, left: 0 });
    // Without a countdown the current part never looks finished before it is.
    expect(planNow({ ...scene(0), timer: { startedAt: 0 } }, 999_000).done).toBeCloseTo(0.95 / 3, 5);
  });
});

describe('code and messages', () => {
  it('makes readable codes and forgives how they are typed', () => {
    const c = newCode((n) => Uint32Array.from({ length: n }, (_, i) => i * 7919));
    expect(isCode(c)).toBe(true);
    expect(cleanCode(` ${c.slice(0, 3).toLowerCase()} - ${c.slice(3)} `)).toBe(c);
    expect(isCode('ABC0O1')).toBe(false);
  });
  it('ignores what is not a message', () => {
    for (const x of [null, 1, {}, { k: 'scene', v: 1 }, { k: 'pong', v: 1, from: 'a', seq: 1, t0: 'x', t1: 1 }, { k: 'other', v: 1 }]) expect(readMessage(x)).toBeNull();
  });
});

describe('one clock', () => {
  it('trusts the quickest answer', () => {
    const c = clockSync();
    expect(c.offset()).toBeUndefined();
    c.add(0, 5400, 800); // slow on the way there
    c.add(1000, 6010, 1020);
    c.add(2000, 7900, 2900);
    expect(c.offset()).toBe(5000);
  });
});

describe('phone and TV together', () => {
  /** A room with a delay each way, which can be cut. */
  let cut = false;
  let sent: LinkMessage[] = [];
  const members = new Set<(m: LinkMessage) => void>();
  const room = (delay: number): Connect => (_code, onMessage, onOnline) => {
    members.add(onMessage);
    onOnline(true);
    return {
      send: (m) => { if (cut) return; sent.push(m); for (const x of members) if (x !== onMessage) setTimeout(() => { if (members.has(x)) x(structuredClone(m)); }, delay); },
      wake: () => undefined, close: () => { members.delete(onMessage); },
    };
  };
  let kept: string | null = null;
  const store = { get: () => kept, set: (c: string | null) => { kept = c; } };
  let tv: TvState;
  /** The TV's clock runs from 0 and has nothing to do with the phone's. */
  const tvStart = 1_000_000;
  const newTv = (id = 'tv1') => createReceiver(room(60), 'ACDEFG', id, (s) => { tv = s; }, () => false, () => Date.now() - tvStart);
  beforeEach(() => { vi.useFakeTimers({ now: tvStart }); cut = false; sent = []; members.clear(); kept = null; useTvLink.setState({ status: 'off', code: undefined, slow: false, tvSound: false, plain: false }); });
  afterEach(() => vi.useRealTimers());
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const status = () => useTvLink.getState().status;

  it('connects, keeps the same time, and shows changes at once', async () => {
    const t = newTv();
    // The phone's clock is an hour ahead.
    const phone = createPhoneLink(room(60), store, 'p', () => Date.now() + 3_600_000);
    phone.connect('ACDEFG');
    await pass(3000);
    expect([status(), tv.status, kept]).toEqual(['on', 'on', 'ACDEFG']);
    const now = Date.now() + 3_600_000;
    phone.show(scene(0, now));
    await pass(70);
    expect(tv.scene?.heading).toBe('First');
    await pass(10_000 - 70);
    expect(leftMs(tv.scene!.timer, t.phoneNow()!)).toBe(30_000);
    phone.show(scene(0, now, now + 10_000));
    await pass(5000);
    expect(leftMs(tv.scene!.timer, t.phoneNow()!)).toBe(30_000);
    t.close(); phone.disconnect();
  });

  it('sends a scene once, and again only when it was lost', async () => {
    const t = newTv();
    const phone = createPhoneLink(room(10), store, 'p');
    phone.connect('ACDEFG');
    await pass(3000);
    const scenes = () => sent.filter((m) => m.k === 'scene').length;
    phone.show(scene(0));
    phone.show(scene(0));
    await pass(20_000);
    expect(scenes()).toBe(1);
    cut = true;
    phone.show(scene(1));
    await pass(1000);
    cut = false;
    await pass(4000);
    expect(tv.scene?.heading).toBe('Second');
    t.close(); phone.disconnect();
  });

  it('notices a lost connection on both sides and puts the TV back', async () => {
    const t = newTv();
    const phone = createPhoneLink(room(10), store, 'p');
    phone.connect('ACDEFG');
    phone.show(scene(0));
    await pass(3000);
    cut = true;
    await pass(14_000);
    expect([status(), tv.status]).toEqual(['lost', 'lost']);
    phone.show(scene(2));
    cut = false;
    await pass(4000);
    expect([status(), tv.status]).toEqual(['on', 'on']);
    expect(tv.scene?.heading).toBe('Third');
    t.close(); phone.disconnect();
  });

  it('finds the TV again after it was reloaded, and says so when no TV answers', async () => {
    const phone = createPhoneLink(room(10), store, 'p');
    phone.connect('ACDEFG');
    phone.show(scene(0));
    await pass(9000);
    expect([status(), useTvLink.getState().slow, kept]).toEqual(['connecting', true, null]);
    const t = newTv();
    await pass(3000);
    expect(status()).toBe('on');
    t.leave(); t.close();
    await pass(100);
    expect(status()).toBe('lost');
    const again = newTv('tv2');
    await pass(3000);
    expect([status(), tv.scene?.heading]).toEqual(['on', 'First']);
    again.close(); phone.disconnect();
  });

  it('follows one phone at a time', async () => {
    const t = newTv();
    const phone = createPhoneLink(room(10), store, 'p');
    phone.connect('ACDEFG');
    phone.show(scene(0));
    await pass(3000);
    const intruder = room(10)('ACDEFG', () => undefined, () => undefined);
    intruder.send({ k: 'scene', v: 1, from: 'x', seq: 1e15, scene: idle });
    intruder.send({ k: 'bye', v: 1, from: 'x' });
    await pass(100);
    expect(tv.scene?.mode).toBe('run');
    phone.disconnect();
    await pass(100);
    expect([tv.status, tv.scene, kept, status()]).toEqual(['waiting', undefined, null, 'off']);
    t.close();
  });
});
