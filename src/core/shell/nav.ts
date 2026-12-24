// The tabs and the screens inside each. They come from the modules, in the order of the configuration,
// and only as far as this person may open them. See tests/nav.test.ts.
import { routeAllowed, type Can } from '../access/permissions';
import { config } from '../config';
import { t } from '../i18n';
import { modules, type Tab } from '../modules';

/** Every tab of this app: Today, then those of the modules. */
function allTabs(): Tab[] {
  const today: Tab = { key: 'today', label: t.nav.today, icon: 'today', sections: [{ to: '/today', label: t.nav.today }] };
  const place = (k: string) => { const i = config().tabs.indexOf(k); return i < 0 ? config().tabs.length : i; };
  return [today, ...modules().flatMap((m) => m.tabs ?? [])]
    .map((tab, i) => ({ tab, i })).sort((a, b) => place(a.tab.key) - place(b.tab.key) || a.i - b.i).map((x) => x.tab);
}

/** Tabs with only the screens this person may open; a tab with none is left out. */
export function visibleTabs(can: Can): Tab[] {
  return allTabs().map((x) => ({ ...x, sections: x.sections.filter((s) => routeAllowed(s.to, can)) })).filter((x) => x.sections.length > 0);
}

const clean = (path: string) => path.replace(/\/+$/, '') || '/';
const inside = (path: string, to: string) => clean(path) === to || path.startsWith(`${to}/`);

/** The tab a screen belongs to, details included ('/notes/12' belongs to the tab with '/notes'). */
export const tabOf = (path: string): string | undefined =>
  allTabs().find((x) => x.sections.some((s) => inside(path, s.to)))?.key;

export const inSettings = (path: string) => /^\/(settings|account|admin)(\/|$)/.test(path);

/** What the browser tab and a screen reader call this screen. */
export function screenTitle(path: string): string {
  if (inSettings(path)) return t.nav.settings;
  return allTabs().flatMap((x) => x.sections).find((s) => inside(path, s.to))?.label ?? t.nav.today;
}

/** The tab whose top-level screen this is (these show the section bar); undefined on detail screens. */
export const sectionRoot = (path: string, tabs: Tab[]): Tab | undefined => tabs.find((x) => x.sections.some((s) => s.to === clean(path)));

/** The first screen this person may open. */
export const homePath = (can: Can): string => visibleTabs(can)[0]?.sections[0].to ?? '/settings';

