import type { ComponentType } from 'react';
import { config } from '../config';
import { useSettings } from '../data/settings';
import { t } from '../i18n';
import { modules, type TodayItem } from '../modules';
import { pickedTheme, themeById, type Theme, type ThemeId } from '../theme/themes';
import { StandardToday } from './StandardToday';

/** One way to draw the Today page. More looks come from modules (`today.looks`). */
export interface TodayLook {
  id: string;
  name: string;
  help: string;
  /** Colours that go with it. The app follows them until someone picks a theme. */
  theme?: ThemeId;
  Component: ComponentType<{ item?: TodayItem }>;
}

export const looks = (): TodayLook[] => [
  { id: 'standard', name: t.looks.standard, help: t.looks.standardHelp, Component: StandardToday },
  ...modules().flatMap((m) => m.today?.looks ?? []),
];
/** The chosen look, or Standard when it is gone (its module was removed). */
export const lookById = (id: string | undefined): TodayLook => { const all = looks(); return all.find((l) => l.id === id) ?? all[0]; };
export const useTodayLook = (): TodayLook => { const id = useSettings((s) => s.todayLook); return lookById(id); };

/** Colours of the app when nobody picked a theme. */
export const matchingTheme = (look: string | undefined): Theme => themeById(lookById(look).theme ?? config().defaultTheme);
/** A picked theme always wins; otherwise the colours go with the Today page. */
export const themeFor = (s: { themeId?: string; todayLook?: string }): Theme => pickedTheme(s) ?? matchingTheme(s.todayLook);
