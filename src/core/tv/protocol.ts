// What the phone and the TV screen say to each other. Pure TypeScript, shared by the app and the
// small TV page.
//
// The phone owns everything. It sends a complete scene each time something changes; the TV only draws it
// and never decides anything. A lost message is noticed by its number and sent again.

export const TV_PROTOCOL = 1;

/** What the TV shows. The person sets it on the phone. */
export interface TvDisplay {
  demo?: 'small' | 'medium' | 'large';
  timer?: boolean;
  progress?: boolean;
  steps?: boolean;
  /** Where the beeps play. Voice always stays on the phone. */
  audio?: 'phone' | 'tv' | 'both';
}
export const TV_DEFAULTS: Required<TvDisplay> = { demo: 'medium', timer: true, progress: true, steps: true, audio: 'phone' };

/** Addresses of files that are published with the app. Own recordings never leave the phone. */
export interface TvMedia { video?: string; picture?: string }

/** Points on the phone's clock, never "seconds left": the TV works out the rest, so nothing can drift. */
export interface TvTimer {
  startedAt: number;
  /** Missing = no countdown. */
  endsAt?: number;
  /** Set while it stands still: the moment it stopped. */
  stoppedAt?: number;
}

/** Colour of the label, the big number and the bar. */
export type TvTone = 'accent' | 'info' | 'notice' | 'done';

/**
 * What a module puts on the big screen: the TV page and the big-screen view for mirroring draw the same.
 * Everything is optional, and every word comes from the phone in the phone's language.
 */
export interface TvShow {
  /** ready: opened, not started. run: something is going on. finished: the result. */
  mode: 'ready' | 'run' | 'finished';
  /** What is open, in the top corner. */
  title?: string;
  /** What is happening now, large at the top. */
  label?: string;
  tone?: TvTone;
  /** picture: the picture leads (the default). number: countdown and what comes next lead, for breaks. */
  layout?: 'picture' | 'number';
  /** Small line above the heading. */
  above?: string;
  heading?: string;
  facts?: string[];
  /** A sentence or two. */
  text?: string;
  media?: TvMedia;
  steps?: string[];
  timer?: TvTimer;
  paused?: boolean;
  /** Takes the place of the countdown, for example a count. */
  value?: { text: string; unit?: string };
  /** What comes next, in the bottom line. */
  next?: string;
  list?: { title?: string; items: { name: string; detail?: string; picture?: string }[] };
  /** Position in the whole, in milliseconds before, in and after the current part. Shows the bar and the time left. */
  plan?: { before: number; now: number; after: number };
  progress?: string;
  /** Results of a finished one. */
  stats?: { label: string; value: string }[];
  /** A sound when `cue` changes: go starts something, pause a break, change is neutral. */
  cue?: { id: string; sound: 'go' | 'pause' | 'change' | 'finish' };
}

/** A show with the person's own display settings, as it is sent. idle: nothing is open on the phone. */
export interface TvScene extends Omit<TvShow, 'mode'> {
  mode: TvShow['mode'] | 'idle';
  display: Required<TvDisplay>;
  /** Last seconds that beep; 0 when sounds are off. */
  beeps: number;
  sound: boolean;
}

export type PhoneMessage =
  | { k: 'hi'; v: number; from: string }
  | { k: 'scene'; v: number; from: string; seq: number; scene: TvScene }
  | { k: 'pong'; v: number; from: string; seq: number; t0: number; t1: number }
  | { k: 'bye'; v: number; from: string };
export type TvMessage =
  | { k: 'ping'; v: number; tv: string; t0: number; seq: number; to?: string; sound: boolean }
  | { k: 'off'; v: number; tv: string };
export type LinkMessage = PhoneMessage | TvMessage;

export function readMessage(x: unknown): LinkMessage | null {
  if (!x || typeof x !== 'object') return null;
  const m = x as Record<string, unknown>;
  if (typeof m.v !== 'number') return null;
  const n = (k: string) => typeof m[k] === 'number' && Number.isFinite(m[k]);
  const s = (k: string) => typeof m[k] === 'string';
  switch (m.k) {
    case 'hi': case 'bye': return s('from') ? (m as unknown as LinkMessage) : null;
    case 'scene': return s('from') && n('seq') && !!m.scene && typeof m.scene === 'object' ? (m as unknown as LinkMessage) : null;
    case 'pong': return s('from') && n('seq') && n('t0') && n('t1') ? (m as unknown as LinkMessage) : null;
    case 'ping': return s('tv') && n('seq') && n('t0') ? (m as unknown as LinkMessage) : null;
    case 'off': return s('tv') ? (m as unknown as LinkMessage) : null;
    default: return null;
  }
}

// ---------- code ----------
/** No 0/O, 1/I/L, 2/Z, 5/S, 8/B: easy to read from across the room. */
const LETTERS = 'ACDEFGHJKMNPQRTUVWXY34679';
export const CODE_LENGTH = 6;

export function newCode(random: (n: number) => Uint32Array): string {
  return [...random(CODE_LENGTH)].map((x) => LETTERS[x % LETTERS.length]).join('');
}
/** What was typed, in the form the TV shows it. */
export const cleanCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
export const isCode = (c: string | null | undefined): c is string => !!c && c.length === CODE_LENGTH && [...c].every((x) => LETTERS.includes(x));

// ---------- one clock ----------
/** Older answers are dropped, so a clock that was changed on one side is followed. */
const SAMPLES = 8;

/**
 * How far the phone's clock is from the TV's. Each ping gives one estimate, which is off by at most half
 * of its round trip, so the fastest of the last few is used.
 */
export function clockSync() {
  let samples: { rtt: number; offset: number }[] = [];
  return {
    add(t0: number, t1: number, t2: number) {
      const rtt = Math.max(0, t2 - t0);
      samples = [...samples, { rtt, offset: t1 - (t0 + t2) / 2 }].slice(-SAMPLES);
    },
    offset: () => (samples.length ? samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset : undefined),
    reset() { samples = []; },
  };
}

// ---------- reading a scene ----------
export const timerNow = (t: TvTimer, phoneNow: number) => t.stoppedAt ?? phoneNow;
export const leftMs = (t: TvTimer | undefined, phoneNow: number) => (t?.endsAt === undefined ? undefined : Math.max(0, t.endsAt - timerNow(t, phoneNow)));
export const spentMs = (t: TvTimer | undefined, phoneNow: number) => (t ? Math.max(0, timerNow(t, phoneNow) - t.startedAt) : 0);

/** Share done and time left, for the bar. Without a countdown the current part is an estimate and fills up when it is done. */
export function planNow(s: TvScene, phoneNow: number): { done: number; left: number } {
  if (s.mode === 'finished') return { done: 1, left: 0 };
  if (!s.plan) return { done: 0, left: 0 };
  const { before, now, after } = s.plan;
  const total = before + now + after || 1;
  const left = leftMs(s.timer, phoneNow);
  const len = s.timer?.endsAt === undefined ? now : s.timer.endsAt - s.timer.startedAt;
  const within = left === undefined ? Math.min(0.95, spentMs(s.timer, phoneNow) / (now || 1)) : len > 0 ? 1 - left / len : 1;
  return { done: Math.min(1, (before + within * now) / total), left: (left ?? Math.max(0, now - spentMs(s.timer, phoneNow))) + after };
}
