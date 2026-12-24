import { useSyncExternalStore } from 'react';
import { config } from '../config';
import { launchHandle } from '../launch/prefs';
import { replaySplash } from '../launch/splashHtml';

/** Whether the intro is open over the app. Starts open when the boot script decided so. */
let open: boolean | undefined;
const now = () => (open ??= !!launchHandle()?.plan.intro);
const listeners = new Set<() => void>();
const set = (v: boolean) => { open = v; listeners.forEach((l) => l()); };

export const useIntroOpen = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, now);
export const closeIntro = () => set(false);

/** Settings, Replay intro: plays the splash again, then the intro. */
export function replayIntro(): void {
  set(true);
  if (config().features.splash) replaySplash(config());
}
