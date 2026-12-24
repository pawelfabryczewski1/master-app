import { TV_PROTOCOL, clockSync, type LinkMessage, type TvScene } from '../protocol';
import type { Connect } from './transport';

/** waiting: no phone yet. on: the phone answers. lost: it stopped answering. outdated: this page is older than the app. */
export interface TvState { status: 'waiting' | 'on' | 'lost' | 'outdated'; scene?: TvScene; online: boolean }

const PING_MS = 3000;
/** The first few pings come quickly, so the clocks agree from the start. */
const QUICK_MS = 250;
const QUICK = 4;
const GONE_MS = 10_000;
/** After this long without a phone the TV stops asking and only listens. */
const QUIET_MS = 15 * 60_000;

/**
 * The TV's side: keeps the last scene and the phone's clock. It never moves anything on by itself.
 * `now` must not jump, e.g. performance.now().
 */
export function createReceiver(connect: Connect, code: string, tv: string, onChange: (s: TvState) => void, hasSound: () => boolean, now: () => number = () => performance.now()) {
  let state: TvState = { status: 'waiting', online: false };
  let phone: string | undefined;
  let seq = -1;
  let heardAt = -Infinity;
  let askedAt = -Infinity;
  let quick = 0;
  const clock = clockSync();
  const v = TV_PROTOCOL;
  const set = (p: Partial<TvState>) => { state = { ...state, ...p }; onChange(state); };

  const ping = () => { askedAt = now(); room.send({ k: 'ping', v, tv, t0: now(), seq, to: phone, sound: hasSound() }); };

  const onMessage = (m: LinkMessage) => {
    if (m.k === 'ping' || m.k === 'off') return;
    // One phone at a time: another one can take over only when the first is gone.
    if (phone && m.from !== phone && now() - heardAt < GONE_MS && state.status !== 'waiting') return;
    if (m.k === 'bye') { if (m.from === phone) { phone = undefined; seq = -1; heardAt = -Infinity; set({ status: 'waiting', scene: undefined }); } return; }
    if (m.v > v) { set({ status: 'outdated' }); return; }
    if (m.from !== phone) { phone = m.from; seq = -1; clock.reset(); }
    heardAt = now();
    // A greeting while connected means the phone started again: answer now, not at the next beat.
    if (state.status !== 'on' || m.k === 'hi') { quick = QUICK; if (state.status !== 'on') set({ status: 'on' }); ping(); }
    if (m.k === 'pong') clock.add(m.t0, m.t1, now());
    if (m.k === 'scene' && m.seq > seq) { seq = m.seq; set({ scene: m.scene }); }
  };

  const room = connect(code, onMessage, (online) => { if (state.online !== online) set({ online }); });

  const beat = () => {
    const t = now();
    if (state.status === 'on' && t - heardAt > GONE_MS) set({ status: 'lost' });
    if (state.status === 'waiting' || state.status === 'outdated' || t - heardAt > QUIET_MS) return;
    if (t - askedAt >= (quick > 0 ? QUICK_MS : PING_MS)) { quick = Math.max(0, quick - 1); ping(); }
  };
  const timer = setInterval(beat, QUICK_MS);

  return {
    /** The time on the phone, or undefined until the first answer. */
    phoneNow: () => { const o = clock.offset(); return o === undefined ? undefined : now() + o; },
    /** Tells the phone at once that sound is available now. */
    refresh: () => { if (state.status === 'on') ping(); },
    wake: () => room.wake(),
    /** The page is closed: the phone takes over without waiting. */
    leave: () => room.send({ k: 'off', v, tv }),
    close: () => { clearInterval(timer); room.close(); },
  };
}
