// All words of the base. English is complete; Polish can be added as a second file of the same shape.
// The language is read once at the start, so changing it reloads the app.
import { config, type AppTexts } from '../config';
import { local } from '../storage';
import { coreEn, type CoreTexts } from './core.en';

export type Language = 'en' | 'pl';
/** Add `pl: corePl` here once src/core/i18n/core.pl.ts exists. */
const CORE: Partial<Record<Language, (app: string) => CoreTexts>> = { en: coreEn };
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', pl: 'Polski' };

/** Languages that have both the words of the base and those of the app. */
export const languages = (): Language[] => (Object.keys(CORE) as Language[]).filter((l) => config().texts[l]);
export const language = (): Language => { const l = local.get('language') as Language; return languages().includes(l) ? l : 'en'; };
export function setLanguage(l: Language): void {
  if (l === language()) return;
  local.set('language', l);
  location.reload();
}

/** Words of the base, and of the app under `t.app`. */
export let t: CoreTexts & { app: AppTexts };
export function loadTexts(): void {
  const l = language();
  t = { ...CORE[l]!(config().name), app: config().texts[l] ?? config().texts.en };
}

/** For dates and numbers. */
export const locale = () => (language() === 'pl' ? 'pl-PL' : 'en-GB');
