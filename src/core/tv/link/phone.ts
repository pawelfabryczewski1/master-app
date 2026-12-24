import { create } from 'zustand';
import { local, session } from '../../storage';
import { TV_PROTOCOL, isCode, type LinkMessage, type TvScene } from '../protocol';
import { appRooms, type Connect, type Transport } from './transport';

/**
 * The phone's side of the TV screen. It only sends: nothing the TV says can change what is running.
 * A TV counts as connected only while it keeps answering.
 */
export type LinkStatus = 'off' | 'connecting' | 'on' | 'lost';
interface LinkState {
  status: LinkStatus;
  code?: string;
  /** Connecting has taken a while: probably a wrong code, or the TV page is closed. */
  slow: boolean;
  /** The TV can make sounds (someone pressed a key on it). */
  tvSound: boolean;
  /** Use the ordinary screen although the TV is connected. */
  plain: boolean;
}
export const useTvLink = create<LinkState>()(() => ({ status: 'off', slow: false, tvSound: false, plain: false }));

export const TV_GONE_MS = 10_000;
const SLOW_MS = 8000;
const HI_MS = 2000;

export interface LinkStore { get(): string | null; set(code: string | null): void }

export function createPhoneLink(connect: Connect, store: LinkStore, from: string, now: () => number = Date.now) {
  let room: Transport | undefined;
  let beat: ReturnType<typeof setInterval> | undefined;
  // Starts from the time, so after a reload it is still higher than what the TV has.
  let seq = now();
  let scene: TvScene | undefined;
  let json = '';
  let seenAt = 0;
  let since = 0;
  const v = TV_PROTOCOL;
  const set = (p: Partial<LinkState>) => useTvLink.setState(p);
  const status = () => useTvLink.getState().status;

  const sendScene = () => { if (scene) room?.send({ k: 'scene', v, from, seq, scene }); };

  const onMessage = (m: LinkMessage) => {
    if (m.k === 'off') { seenAt = 0; if (status() === 'on') set({ status: 'lost', tvSound: false }); return; }
    if (m.k !== 'ping' || (m.to && m.to !== from)) return;
    room?.send({ k: 'pong', v, from, seq, t0: m.t0, t1: now() });
    seenAt = now();
    const s = useTvLink.getState();
    if (s.status !== 'on' || s.tvSound !== m.sound) set({ status: 'on', slow: false, tvSound: m.sound });
    if (s.status !== 'on' && s.code) store.set(s.code);
    if (m.seq !== seq) sendScene();
  };

  const check = () => {
    const s = useTvLink.getState();
    if (s.status === 'on' && now() - seenAt > TV_GONE_MS) set({ status: 'lost', tvSound: false });
    if (s.status === 'connecting' && !s.slow && now() - since >= SLOW_MS) set({ slow: true });
    // Until the TV answers: it may have been switched on or reloaded just now.
    if (status() !== 'on') room?.send({ k: 'hi', v, from });
  };

  const shut = () => { clearInterval(beat); room?.close(); room = undefined; };

  const api = {
    connect(code: string) {
      if (room && useTvLink.getState().code === code && status() !== 'off') { room.wake(); return; }
      shut();
      since = now();
      set({ status: 'connecting', code, slow: false, tvSound: false });
      room = connect(code, onMessage, (online) => { if (online) check(); });
      check();
      beat = setInterval(check, HI_MS);
    },
    /** Goes back to the TV used last. */
    resume() { const code = store.get(); if (isCode(code) && !room) api.connect(code); },
    /** The person's own choice: the TV is forgotten. */
    disconnect() {
      room?.send({ k: 'bye', v, from });
      shut();
      store.set(null);
      set({ status: 'off', code: undefined, slow: false, tvSound: false, plain: false });
    },
    /** Sends a scene when it differs from the last one. */
    show(next: TvScene) {
      const j = JSON.stringify(next);
      if (j === json) return;
      json = j;
      scene = next;
      seq += 1;
      sendScene();
    },
    /** Back from another app or a locked screen. */
    wake() { if (room) { room.wake(); check(); } },
  };
  return api;
}

const KEY = 'tv-screen';
const storage: LinkStore = { get: () => local.get(KEY), set: (c) => { if (c) local.set(KEY, c); else local.remove(KEY); } };
/** Kept over a reload, so the TV knows it is the same phone. */
function phoneId(): string {
  const kept = session.get(KEY);
  if (kept) return kept;
  const id = Math.random().toString(36).slice(2, 12);
  session.set(KEY, id);
  return id;
}
let link: ReturnType<typeof createPhoneLink> | undefined;
/** This phone's connection to a TV. */
export const phoneLink = () => (link ??= createPhoneLink(appRooms, storage, phoneId()));

/** Address of the page the TV opens. */
export const tvPageUrl = () => new URL(`${import.meta.env?.BASE_URL ?? '/'}tv/`, location.href).href;
