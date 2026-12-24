import { useEffect, useLayoutEffect, useState } from 'react';
import { create } from 'zustand';
import { useTv } from '../tv/airplay';

/**
 * Landscape layout of a running session. Only the layout changes: what is running lives in its own page
 * and never notices.
 *
 * iPhone doesn't let a web app turn the screen. So the button turns the page instead: with the phone held
 * sideways it looks the same, also with Portrait Orientation Lock on. When iPhone turns the screen by itself,
 * the page goes back to normal. Where the browser can turn the screen (Android), that is used.
 */
interface LandscapeState {
  /** Your choice with the button. It lasts until the phone is upright again; undefined = automatic. */
  want?: 'on' | 'off';
  /** The landscape layout is on screen. */
  shown: boolean;
  /** The page is turned, because the screen is not. */
  turned: boolean;
}
export const useLandscape = create<LandscapeState>()(() => ({ shown: false, turned: false }));

export type Hold = 'upright' | 'sideways' | 'wide';
/** sideways: a phone on its side. wide: a tablet or computer, where nothing changes by itself. */
export const holdOf = (w: number, h: number): Hold => (w <= h ? 'upright' : h <= 500 ? 'sideways' : 'wide');

/** Whether to show the landscape layout, and whether the page has to be turned for it. */
export function landscapeView(hold: Hold, want: LandscapeState['want'], auto: boolean): { on: boolean; turned: boolean } {
  const on = want ? want === 'on' : auto && hold === 'sideways';
  return { on, turned: on && hold === 'upright' };
}

type Lockable = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };
let locked = false;

export async function enterLandscape() {
  const orientation = screen.orientation as Lockable | undefined;
  // Only where the screen can really be turned; Safari has no lock, and full screen alone would not help.
  if (holdNow() === 'upright' && orientation?.lock && document.fullscreenEnabled && matchMedia('(pointer: coarse)').matches) {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await orientation.lock('landscape');
      locked = true;
    } catch {
      // Not allowed to turn the screen: turn the page.
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    }
  }
  useLandscape.setState({ want: 'on' });
}

/** Lets go of the screen, e.g. when the session ends. */
function unlock() {
  if (!locked) return;
  locked = false;
  screen.orientation?.unlock?.();
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

export function leaveLandscape() {
  // Held upright, portrait is what automatic gives anyway, so turning the phone later works again.
  useLandscape.setState({ want: holdNow() === 'upright' ? undefined : 'off' });
  unlock();
}

const holdNow = () => holdOf(innerWidth, innerHeight);

/** Follows how the phone is held while `active`, and turns the page when needed. Never remembers more than the layout. */
export function useLandscapeMode(active: boolean, auto: boolean): boolean {
  const want = useLandscape((s) => s.want);
  const [hold, setHold] = useState<Hold>(holdNow);
  const bigScreen = useTv((s) => s.bigScreen);
  useEffect(() => {
    let was = holdNow();
    const turn = () => {
      const is = holdNow();
      if (is === was) return;
      // Upright again after being sideways: back to portrait, and automatic from here on.
      if (is === 'upright') { locked = false; useLandscape.setState({ want: undefined }); }
      was = is;
      setHold(is);
    };
    window.addEventListener('resize', turn);
    return () => window.removeEventListener('resize', turn);
  }, []);
  const view = landscapeView(hold, want, auto);
  const on = active && !bigScreen && view.on;
  const turned = on && view.turned;
  useLayoutEffect(() => { useLandscape.setState({ shown: on }); return () => useLandscape.setState({ shown: false }); }, [on]);
  useLayoutEffect(() => {
    if (!turned) return;
    document.documentElement.dataset.turned = '';
    useLandscape.setState({ turned: true });
    return () => { delete document.documentElement.dataset.turned; useLandscape.setState({ turned: false }); };
  }, [turned]);
  useEffect(() => { if (!active) { unlock(); useLandscape.setState({ want: undefined }); } }, [active]);
  useEffect(() => () => { unlock(); useLandscape.setState({ want: undefined }); }, []);
  return on;
}

/** Where a finger is, from top to bottom of the page as you see it. */
export const pointerY = (e: { clientX: number; clientY: number }) => (useLandscape.getState().turned ? innerWidth - e.clientX : e.clientY);
