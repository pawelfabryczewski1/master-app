import type { AppConfig, Art } from '../config.ts';
import { bootLaunch } from './boot.ts';
import { decideLaunch } from './decide.ts';

/**
 * The splash lives in index.html (put there by the Vite plugin in vite.config.ts), not in React, so it
 * paints with the first frame, before the app's JavaScript has loaded. Plain SVG and CSS: no library,
 * only transform, opacity and clip-path, and coloured by the theme's CSS variables.
 *
 * Timeline (full, about 1.85 s):
 *   0.08-0.58 s  the symbol pops in, if the brand has one
 *   0.35-0.95 s  the name is wiped in from the left
 *   0.80-1.25 s  an accent line draws under it
 *   1.50-1.85 s  everything fades and grows into the intro or the app (the last frame is held, at most
 *                until 4 s, while the app is still starting, for example on the very first launch)
 * Reduced motion: the logo fades in and out (about 1.2 s). A tap or any key skips.
 */
const art = (a: Art, cls: string) => `<svg class="${cls}" viewBox="0 0 ${a.width} ${a.height}" fill="none">${a.svg}</svg>`;

export const splashMarkup = ({ brand }: Pick<AppConfig, 'brand'>): string => `<div id="splash" aria-hidden="true">
<div class="sp-lockup">
${brand.mark ? art(brand.mark, 'sp-mark') : ''}
${art(brand.word, 'sp-word')}
<div class="sp-line"></div>
</div>
</div>`;

export const SPLASH_CSS = `
#splash{display:none}
html[data-splash] #splash{display:flex;position:fixed;inset:0;z-index:1000;align-items:center;justify-content:center;background:var(--color-bg);will-change:opacity,transform}
.sp-lockup{display:flex;flex-direction:column;align-items:center;gap:clamp(12px,2.5vh,20px)}
.sp-mark{width:clamp(84px,24vw,120px);height:auto;overflow:visible}
.sp-word{width:clamp(200px,58vw,300px);height:auto}
.sp-line{width:clamp(64px,18vw,96px);height:5px;border-radius:3px;background:var(--color-accent)}
html[data-splash=full] .sp-mark{animation:sp-pop .5s cubic-bezier(.3,1.4,.5,1) .08s both}
html[data-splash=full] .sp-word{animation:sp-wipe .6s cubic-bezier(.6,0,.2,1) .35s both}
html[data-splash=full] .sp-line{animation:sp-draw .45s cubic-bezier(.22,.9,.3,1) .8s both}
html[data-splash][data-splash-exit] #splash{animation:splash-out .35s cubic-bezier(.4,0,.2,1) both}
html[data-splash=fade] .sp-lockup{animation:sp-fadein .25s ease-out both}
html[data-splash=skip] #splash{animation:splash-out .18s ease-in both}
@keyframes sp-pop{0%{transform:scale(0)}65%{transform:scale(1.1)}100%{transform:scale(1)}}
@keyframes sp-wipe{0%{clip-path:inset(0 100% 0 0);transform:translateX(-8px)}100%{clip-path:inset(0 0 0 0);transform:none}}
@keyframes sp-draw{0%{transform:scaleX(0)}100%{transform:none}}
@keyframes sp-fadein{from{opacity:0}to{opacity:1}}
@keyframes splash-out{0%{opacity:1;transform:none}100%{opacity:0;transform:scale(1.06);visibility:hidden}}
@media (prefers-reduced-motion:reduce){html[data-splash] #splash{transform:none!important}}
`.trim();

/** The inline <head> script: theme colours, launch decision and splash. */
export function bootScript(c: Pick<AppConfig, 'id' | 'introVersion' | 'features'>): string {
  return `(${bootLaunch.toString()})(window,${decideLaunch.toString()},${JSON.stringify({ id: c.id, introVersion: c.features.intro ? c.introVersion : 0, splash: c.features.splash })});`;
}

/** Puts the splash back into the page and plays it (Settings, Replay intro). */
export function replaySplash(c: Pick<AppConfig, 'brand'>): void {
  const w = window as Window & { __launch?: { run: (m: 'full' | 'fade') => void } };
  document.getElementById('splash')?.remove();
  document.body.insertAdjacentHTML('afterbegin', splashMarkup(c));
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  w.__launch?.run(reduced ? 'fade' : 'full');
}
