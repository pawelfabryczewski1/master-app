import { useSyncExternalStore } from 'react';
import type { LaunchHandle } from './boot';
import { config } from '../config';
import { local } from '../storage';

/**
 * Launch preferences and markers. They live in localStorage, not IndexedDB, because the
 * inline boot script must read them synchronously before the first frame.
 */
export interface LaunchPrefs {
  introSeen: number;
  lastActive: number;
  /** Show the intro on every launch (it always shows on first launch and after big updates). */
  showIntro: boolean;
  playSplash: boolean;
  /** Short sound with the splash. Off by default; also needs Sound on in Settings. */
  splashSound: boolean;
}

const KEY = 'launch';
const DEFAULTS: LaunchPrefs = { introSeen: 0, lastActive: 0, showIntro: false, playSplash: true, splashSound: false };

function read(): LaunchPrefs {
  return { ...DEFAULTS, ...local.json<Partial<LaunchPrefs>>(KEY) };
}

let cache: LaunchPrefs | undefined;
const listeners = new Set<() => void>();

export function getLaunchPrefs(): LaunchPrefs {
  return (cache ??= read());
}

export function setLaunchPrefs(patch: Partial<LaunchPrefs>): void {
  // Re-read first, so another tab's (or the boot script's) changes are not overwritten.
  cache = { ...read(), ...patch };
  local.set(KEY, JSON.stringify(cache));
  listeners.forEach((l) => l());
}

export function useLaunchPrefs(): LaunchPrefs {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getLaunchPrefs);
}

export const markIntroSeen = () => setLaunchPrefs({ introSeen: config().introVersion });

/** The handle the inline boot script left on window (absent in tests). */
export function launchHandle(): LaunchHandle | undefined {
  return (window as Window & { __launch?: LaunchHandle }).__launch;
}

/** Resolves when the splash has gone (at once if there was none). */
export function whenSplashDone(cb: () => void): () => void {
  if (launchHandle()?.done ?? true) { cb(); return () => undefined; }
  window.addEventListener('launch:splash-done', cb, { once: true });
  return () => window.removeEventListener('launch:splash-done', cb);
}

/** Remembers when the app was last in use, for "skip the splash if opened recently". */
export function trackActivity(): void {
  const touch = () => setLaunchPrefs({ lastActive: Date.now() });
  touch();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') touch(); });
  window.addEventListener('pagehide', touch);
}
