import { describe, expect, it } from 'vitest';
import { decideLaunch, type LaunchState } from '../src/core/launch/decide';
import { bootLaunch, type LaunchHandle } from '../src/core/launch/boot';
import { bootScript, SPLASH_CSS, splashMarkup } from '../src/core/launch/splashHtml';
import { shouldTryVideo } from '../src/core/intro/introMedia';
import { appConfig } from '../src/app/config';

const APP = { id: 'masterapp', introVersion: 1, splash: true };
const CLIP = { mp4: 'intro/a.mp4', poster: 'intro/a.jpg' };
const NOW = 1_800_000_000_000;
const MIN = 60_000;
const base: LaunchState = { introSeen: 1, lastActive: NOW - 60 * MIN, showIntro: false, playSplash: true };

describe('decideLaunch', () => {
  it('first launch: full splash + intro', () => {
    expect(decideLaunch({ ...base, introSeen: 0, lastActive: 0 }, NOW, 1, false)).toEqual({ splash: 'full', intro: true });
  });
  it('after a big update (intro version bumped): intro again', () => {
    expect(decideLaunch(base, NOW, 2, false).intro).toBe(true);
  });
  it('later launch: short splash only', () => {
    expect(decideLaunch(base, NOW, 1, false)).toEqual({ splash: 'full', intro: false });
  });
  it('opened in the last 10 minutes: straight in', () => {
    expect(decideLaunch({ ...base, lastActive: NOW - 3 * MIN }, NOW, 1, false)).toEqual({ splash: 'none', intro: false });
  });
  it('"Show intro on launch" shows it every time, with the splash even if recent', () => {
    expect(decideLaunch({ ...base, showIntro: true, lastActive: NOW - MIN }, NOW, 1, false)).toEqual({ splash: 'full', intro: true });
  });
  it('"Play splash animation" off: no splash, intro still on first launch', () => {
    expect(decideLaunch({ ...base, playSplash: false, introSeen: 0 }, NOW, 1, false)).toEqual({ splash: 'none', intro: true });
  });
  it('reduced motion: fade instead of the animation', () => {
    expect(decideLaunch(base, NOW, 1, true).splash).toBe('fade');
  });
  it('a clock that went backwards counts as not recent', () => {
    expect(decideLaunch({ ...base, lastActive: NOW + 5 * MIN }, NOW, 1, false).splash).toBe('full');
  });
});

/** Minimal window for the boot script. */
function fakeWindow(store: Record<string, string>, reduced = false) {
  const attrs: Record<string, string> = {};
  const vars: Record<string, string> = {};
  const listeners: string[] = [];
  const w = {
    localStorage: { getItem: (k: string) => store[k] ?? null },
    matchMedia: () => ({ matches: reduced }),
    performance: { now: () => 0 },
    setTimeout: () => 0,
    dispatchEvent: () => true,
    document: {
      documentElement: { style: { setProperty: (k: string, v: string) => { vars[k] = v; } }, setAttribute: (k: string, v: string) => { attrs[k] = v; }, removeAttribute: (k: string) => { delete attrs[k]; } },
      querySelector: () => null,
      getElementById: () => null,
      addEventListener: (t: string) => { listeners.push(t); },
      removeEventListener: () => undefined,
    },
  };
  return { w: w as unknown as Window & { __launch?: LaunchHandle }, attrs, vars, listeners };
}

describe('bootLaunch (inline script)', () => {
  it('applies cached theme colours before the first frame', () => {
    const f = fakeWindow({ 'masterapp:theme-tokens': JSON.stringify({ '--color-bg': '#ffffff', '--color-accent': '#b93a08' }) });
    bootLaunch(f.w, decideLaunch, APP);
    expect(f.vars['--color-bg']).toBe('#ffffff');
  });
  it('first launch starts the splash and allows tap to skip', () => {
    const f = fakeWindow({});
    const h = bootLaunch(f.w, decideLaunch, APP);
    expect(h.plan).toEqual({ splash: 'full', intro: true });
    expect(f.attrs['data-splash']).toBe('full');
    expect(f.listeners).toContain('pointerdown');
    expect(h.isReady).toBe(false);
    h.ready();
    expect(h.isReady).toBe(true);
    expect(f.w.__launch).toBe(h);
  });
  it('reads the settings toggles and falls back safely on bad data', () => {
    const off = fakeWindow({ 'masterapp:launch': JSON.stringify({ introSeen: 1, playSplash: false }) });
    expect(bootLaunch(off.w, decideLaunch, APP).plan).toEqual({ splash: 'none', intro: false });
    expect(off.attrs['data-splash']).toBeUndefined();
    const bad = fakeWindow({ 'masterapp:launch': '{not json' });
    expect(bootLaunch(bad.w, decideLaunch, APP).plan.intro).toBe(true);
  });
  it('ignores what another app on the same address saved', () => {
    const f = fakeWindow({ 'theme-tokens': JSON.stringify({ '--color-bg': '#ffffff' }), launch: JSON.stringify({ introSeen: 9, playSplash: false }), 'other:launch': JSON.stringify({ introSeen: 9 }) });
    expect(bootLaunch(f.w, decideLaunch, APP).plan).toEqual({ splash: 'full', intro: true });
    expect(f.vars).toEqual({});
  });
  it('an app can do without splash and intro', () => {
    const f = fakeWindow({});
    expect(bootLaunch(f.w, decideLaunch, { ...APP, splash: false, introVersion: 0 }).plan).toEqual({ splash: 'none', intro: false });
  });
  it('reduced motion uses the fade', () => {
    const f = fakeWindow({}, true);
    bootLaunch(f.w, decideLaunch, APP);
    expect(f.attrs['data-splash']).toBe('fade');
  });
});

describe('splash html', () => {
  it('serialised boot script is self-contained and parses', () => {
    const src = bootScript(appConfig);
    expect(() => new Function(src)).not.toThrow();
    expect(src).not.toMatch(/\bimport\b|require\(/);
    expect(src).toContain('"id":"masterapp"');
  });
  it('stays tiny (well under 100 KB) and uses theme tokens, not fixed colours', () => {
    const total = bootScript(appConfig).length + SPLASH_CSS.length + splashMarkup(appConfig).length;
    expect(total).toBeLessThan(15_000);
    expect(SPLASH_CSS).toContain('var(--color-accent');
    expect(splashMarkup(appConfig)).toContain('var(--color-text');
  });
  it('the full animation stays within 1.5–2.5 s', () => {
    // exit starts at 1.5 s and lasts 0.35 s
    expect(bootScript(appConfig)).toMatch(/mode === "full" \? 1500 : 900/);
    const dur = Number(SPLASH_CSS.match(/data-splash-exit\] #splash\{animation:splash-out ([\d.]+)s/)![1]);
    expect(1.5 + dur).toBeGreaterThanOrEqual(1.5);
    expect(1.5 + dur).toBeLessThanOrEqual(2.5);
  });
});

describe('intro video', () => {
  it('plays on a decent connection with motion allowed', () => {
    expect(shouldTryVideo(CLIP, {}, false)).toBe(true);
    expect(shouldTryVideo(CLIP, { connection: { effectiveType: '4g' } }, false)).toBe(true);
  });

  it('is optional', () => { expect(shouldTryVideo(undefined, {}, false)).toBe(false); });
  it('is skipped with reduced motion, Data Saver or slow networks', () => {
    expect(shouldTryVideo(CLIP, {}, true)).toBe(false);
    expect(shouldTryVideo(CLIP, { connection: { saveData: true } }, false)).toBe(false);
    for (const effectiveType of ['3g', '2g', 'slow-2g']) {
      expect(shouldTryVideo(CLIP, { connection: { effectiveType } }, false)).toBe(false);
    }
  });
});
