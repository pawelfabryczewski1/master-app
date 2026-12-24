// What makes this app MasterApp. A new app changes this file and brand.ts, and nothing in src/core.
// The build reads it too (name, icons, address of the first frame), so it must stay free of browser code.
import type { AppConfig } from '../core/config.ts';
import { brand } from './brand.ts';
import { textsEn } from './texts.en.ts';

export const appConfig: AppConfig = {
  id: 'masterapp',
  name: 'MasterApp',
  description: 'Master your sport, one skill at a time.',
  brand,
  defaultTheme: 'midnight',
  introVersion: 2,
  tabs: ['today', 'sports', 'progress'],
  roleNames: {},
  features: { splash: true, intro: true, tv: true, backup: true },
  texts: { en: textsEn },
};
