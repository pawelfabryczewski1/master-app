import type { LaunchPlan, LaunchState } from './decide.ts';

/**
 * Runs inline in <head> before anything paints (see splashHtml.ts), so the first frame already
 * has the user's theme colours and the splash: no blank or default-coloured flash.
 *
 * Serialised with toString(): no imports, no outer variables. `decide` is passed in.
 */
export interface LaunchHandle {
  plan: LaunchPlan;
  /** performance.now() when the splash started. */
  t0: number;
  /** True once the splash has gone (or there was none). */
  done: boolean;
  /** Wires up a #splash element that is in the page: tap to skip, removal at the end. */
  run: (mode: 'full' | 'fade') => void;
  /** Called by the app once its first screen has rendered. */
  ready: () => void;
  isReady: boolean;
}


export function bootLaunch(
  w: Window & { __launch?: LaunchHandle },
  decide: (s: LaunchState, now: number, introVersion: number, reducedMotion: boolean) => LaunchPlan,
  app: { id: string; introVersion: number; splash: boolean },
): LaunchHandle {
  const doc = w.document;
  const root = doc.documentElement;
  let ls: Storage | null = null;
  try { ls = w.localStorage; } catch { /* private mode */ }
  const read = (k: string) => { try { return ls ? JSON.parse(ls.getItem(app.id + ':' + k) || 'null') : null; } catch { return null; } };

  // 1. Theme colours from the last session.
  const tokens = read('theme-tokens');
  if (tokens && typeof tokens === 'object') {
    for (const k in tokens) root.style.setProperty(k, String(tokens[k]));
    const bg = tokens['--color-bg'];
    const meta = doc.querySelector('meta[name="theme-color"]');
    if (bg && meta) meta.setAttribute('content', bg);
  }

  // 2. What to show.
  const st = read('launch') || {};
  const state: LaunchState = {
    introSeen: Number(st.introSeen) || 0,
    lastActive: Number(st.lastActive) || 0,
    showIntro: st.showIntro === true,
    playSplash: st.playSplash !== false,
  };
  let reduced = false;
  try { reduced = w.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* old browser */ }
  const plan = decide(state, Date.now(), app.introVersion, reduced);
  if (!app.splash) plan.splash = 'none';

  const handle: LaunchHandle = {
    plan,
    t0: w.performance ? w.performance.now() : 0,
    done: plan.splash === 'none',
    isReady: false,
    ready() {
      handle.isReady = true;
      w.dispatchEvent(new Event('launch:app-ready'));
    },
    run(mode) {
      root.setAttribute('data-splash', mode);
      handle.done = false;
      handle.t0 = w.performance ? w.performance.now() : 0;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        const el = doc.getElementById('splash');
        if (el) el.remove();
        root.removeAttribute('data-splash');
        root.removeAttribute('data-splash-exit');
        doc.removeEventListener('pointerdown', skip, true);
        doc.removeEventListener('keydown', skip, true);
        handle.done = true;
        w.dispatchEvent(new Event('launch:splash-done'));
      };
      const skip = () => { if (!finished) root.setAttribute('data-splash', 'skip'); w.setTimeout(finish, 200); };
      // Exit at 1.5 s (fade: 0.9 s), but hold the last frame (up to SPLASH_MAX_WAIT) if the app is still starting,
      // so the splash never hands over to an empty screen.
      const exit = () => { if (!finished && root.getAttribute('data-splash') !== 'skip') root.setAttribute('data-splash-exit', ''); };
      w.setTimeout(() => { if (handle.isReady) exit(); else w.addEventListener('launch:app-ready', exit, { once: true }); }, mode === 'full' ? 1500 : 900);
      w.setTimeout(exit, 4000);
      doc.addEventListener('pointerdown', skip, true);
      doc.addEventListener('keydown', skip, true);
      // The exit animation ends the splash; the timer is a safety net (hidden tab, no animations).
      doc.addEventListener('animationend', (e) => { if ((e as AnimationEvent).animationName === 'splash-out') finish(); });
      w.setTimeout(finish, 4600);
    },
  };
  w.__launch = handle;
  if (plan.splash !== 'none') handle.run(plan.splash);
  return handle;
}
