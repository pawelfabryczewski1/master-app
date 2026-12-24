/**
 * Original synthesized cue sounds (Web Audio), so no audio files are needed.
 *
 * iPhone notes
 * - Audio can only start after a tap, so `unlock()` is called from the Start button.
 * - `navigator.audioSession.type = 'ambient'` asks Safari to mix our beeps with
 *   music from another app instead of stopping it (Audio Session API, Safari 16.4+).
 */
type AudioSessionNav = Navigator & { audioSession?: { type: string } };

let ctx: AudioContext | null = null;

/**
 * 'mix': mixes with your music, but the iPhone silent switch mutes it.
 * 'loud': plays even on silent, but iOS may pause music from other apps.
 */
export type CueAudioMode = 'mix' | 'loud';
let mode: CueAudioMode = 'mix';

export function setCueAudioMode(m: CueAudioMode) {
  mode = m;
  applySession();
}

/** While a video is sent to a TV, iPhone needs the app to count as media playback. */
let streaming = false;

export function setStreamingAudio(on: boolean) {
  if (streaming === on) return;
  streaming = on;
  applySession();
  // Changing where sound goes can suspend the cue sounds.
  if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
}

function applySession() {
  try {
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession) nav.audioSession.type = streaming || mode === 'loud' ? 'playback' : 'ambient';
  } catch {
    /* not supported */
  }
}

export function audioStatus() {
  const nav = navigator as AudioSessionNav;
  return { context: ctx?.state ?? 'none', session: nav.audioSession?.type ?? 'unsupported', path: lastPath };
}

export function unlockAudio() {
  applySession();
  if (!ctx || ctx.state === 'closed') {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  // Safari can also report 'interrupted' (after a call, Siri or the app going to the background).
  if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  // A silent blip fully unlocks output on iOS.
  tone(440, 0.01, 0.0001);
  unlockElements();
}

/** Re-unlock on every tap: iPhone may suspend audio again after the app was in the background. */
export function installTapUnlock(onTap: () => void) {
  const h = () => { if (!ctx || ctx.state !== 'running') unlockAudio(); onTap(); };
  for (const ev of ['pointerdown', 'touchend', 'click'] as const) document.addEventListener(ev, h, { capture: true, passive: true });
}

type Tone = { f: number; d: number; v: number; at?: number; w?: OscillatorType };

const SOUNDS = {
  /** Short tick for 3-2-1. */
  countdown: [{ f: 880, d: 0.15, v: 0.4, w: 'square' }],
  /** Rising two-tone: something starts. */
  go: [{ f: 660, d: 0.18, v: 0.45, w: 'square' }, { f: 990, d: 0.35, v: 0.45, at: 0.16, w: 'square' }],
  /** Falling two-tone: a pause starts. */
  pause: [{ f: 660, d: 0.18, v: 0.4 }, { f: 440, d: 0.35, v: 0.4, at: 0.16 }],
  /** Single mid tone: a change. */
  change: [{ f: 740, d: 0.3, v: 0.4, w: 'triangle' }],
  /** Splash: soft low thump + bright tick with the logo. */
  splash: [{ f: 98, d: 0.28, v: 0.55 }, { f: 1318, d: 0.12, v: 0.18, at: 0.05, w: 'triangle' }],
  /** Little fanfare. */
  finish: [{ f: 523, d: 0.2, v: 0.4, w: 'triangle' }, { f: 659, d: 0.2, v: 0.4, at: 0.18, w: 'triangle' }, { f: 784, d: 0.5, v: 0.45, at: 0.36, w: 'triangle' }],
} satisfies Record<string, Tone[]>;
type SoundName = keyof typeof SOUNDS;

function tone(freq: number, seconds: number, volume = 0.35, at = 0, type: OscillatorType = 'sine') {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.02);
}

// ---------- fallback: the same sounds as tiny WAV files in <audio> elements ----------
// iPhone can leave the Web Audio graph "interrupted" when Spotify or a call takes the audio,
// and only a tap can restart it. <audio> elements that were started once inside a tap can
// be replayed later without one, so they keep the cues going.

const wave = (w: OscillatorType | undefined, ph: number) => {
  const x = ph % 1;
  if (w === 'square') return x < 0.5 ? 0.6 : -0.6;
  if (w === 'triangle') return 1 - 4 * Math.abs(x - 0.5);
  return Math.sin(2 * Math.PI * x);
};

export function renderWav(tones: Tone[], rate = 22050): Blob {
  const len = Math.ceil(rate * Math.max(...tones.map((t) => (t.at ?? 0) + t.d + 0.03)));
  const pcm = new Float32Array(len);
  for (const t of tones) {
    const s0 = Math.floor((t.at ?? 0) * rate);
    const n = Math.floor(t.d * rate);
    for (let i = 0; i < n && s0 + i < len; i++) {
      const time = i / rate;
      const env = time < 0.01 ? time / 0.01 : Math.pow(0.0001 / 1, (time - 0.01) / Math.max(0.01, t.d - 0.01));
      pcm[s0 + i] += wave(t.w, t.f * time) * t.v * env;
    }
  }
  const buf = new ArrayBuffer(44 + len * 2);
  const v = new DataView(buf);
  const str = (o: number, x: string) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, len * 2, true);
  for (let i = 0; i < len; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([buf], { type: 'audio/wav' });
}

let elements: Partial<Record<SoundName, HTMLAudioElement>> = {};

function unlockElements() {
  if (typeof Audio === 'undefined') return;
  for (const name of Object.keys(SOUNDS) as SoundName[]) {
    let el = elements[name];
    if (!el) {
      el = new Audio(URL.createObjectURL(renderWav(SOUNDS[name])));
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      elements[name] = el;
    }
    // Start it silently inside the tap so it may be replayed later without one.
    el.muted = true;
    void el.play().then(() => { el!.pause(); el!.currentTime = 0; el!.muted = false; }).catch(() => { el!.muted = false; });
  }
}

let lastPath: 'webaudio' | 'element' | 'none' = 'none';

function play(name: SoundName) {
  if (ctx && ctx.state === 'running') {
    lastPath = 'webaudio';
    for (const t of SOUNDS[name] as Tone[]) tone(t.f, t.d, t.v, t.at ?? 0, t.w ?? 'sine');
    return;
  }
  if (ctx) void ctx.resume().catch(() => undefined);
  const el = elements[name];
  if (el) {
    lastPath = 'element';
    el.currentTime = 0;
    void el.play().catch(() => undefined);
  }
}

export type CueName = Exclude<SoundName, 'splash'>;
export const sounds = {
  countdown: () => play('countdown'),
  go: () => play('go'),
  pause: () => play('pause'),
  change: () => play('change'),
  finish: () => play('finish'),
};

/** Best effort: browsers usually block sound before the first tap, so this may stay silent. */
export function playSplashCue() {
  try {
    unlockAudio();
    play('splash');
  } catch { /* no audio */ }
}

export const lastSoundPath = () => lastPath;
