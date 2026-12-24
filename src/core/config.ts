// What makes this base one particular app. Core reads it and never imports from src/app.
// Used by the build (vite.config.ts) as well, so nothing here may touch the browser.
import type { ThemeId } from './theme/themes.ts';

/** A drawing whose colours come from the theme: use var(--color-text), var(--color-accent) and so on. */
export interface Art { width: number; height: number; svg: string }

export interface Brand {
  /** The name as a drawing, so the splash needs no font. */
  word: Art;
  /** A symbol beside or above the name. Leave it out for a plain wordmark. */
  mark?: Art;
  /** Drawn on a square in the background colour: app icon, favicon and the menu on wide screens. */
  icon: Art;
}

/** Texts that belong to the app and not to the base. */
export interface AppTexts {
  tagline: string;
  /** Three points on the intro page. */
  highlights: { icon: string; title: string; text: string }[];
  /** The main button of the intro. */
  start: string;
  /** Shown when creating an account and under Account. */
  terms: string;
  privacy: string;
  /** Today without anything to do yet. */
  todayEmpty: { title: string; text: string };
}

/** A muted loop behind the intro, in public/. The animated graphic is always drawn under it. */
export interface IntroVideo { mp4: string; webm?: string; poster: string }

export interface Features {
  splash: boolean;
  intro: boolean;
  /** Mirroring guide, sending videos and the separate TV page. */
  tv: boolean;
  backup: boolean;
}

export interface AppConfig {
  /** Lower case letters, digits and dashes. In front of every stored name, so it must never change after publishing. */
  id: string;
  name: string;
  /** One line for the app stores of browsers. */
  description: string;
  brand: Brand;
  /** Colours until someone picks a theme, and those of the first frame ever. */
  defaultTheme: ThemeId;
  /** Raise it to show the intro again to everyone after a big update. */
  introVersion: number;
  introVideo?: IntroVideo;
  /** Order of the tabs by key. Tabs of modules that are not listed come after. */
  tabs: string[];
  /** Other names for the built-in roles; the ones not listed keep their name. */
  roleNames?: Partial<Record<'super_admin' | 'admin' | 'coach' | 'user' | 'viewer', string>>;
  features: Features;
  texts: { en: AppTexts; pl?: AppTexts };
}

let current: AppConfig | undefined;

export function setConfig(c: AppConfig): void {
  if (!/^[a-z][a-z0-9-]*$/.test(c.id)) throw new Error(`"${c.id}" can't be an app id`);
  current = c;
}

/** The app that is running. */
export function config(): AppConfig {
  if (!current) throw new Error('Call configureApp() first (src/app/setup.ts must be the first import).');
  return current;
}

/** A name for something stored in the browser. Apps on the same address share that storage, so every name starts with the app's id. */
export const scoped = (name: string) => `${config().id}:${name}`;
