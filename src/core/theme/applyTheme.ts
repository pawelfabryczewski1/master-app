import { config } from '../config';
import { local } from '../storage';
import { cssVarName, themeById, type ThemeTokens } from './themes';

const KEY = 'theme-id';
let top: string | undefined;

const paintStatusBar = () => {
  const color = top ?? document.documentElement.style.getPropertyValue(cssVarName('bg'));
  if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
};
/** The phone's status bar in a screen's own colour; nothing = the theme's background. */
export function setTopColor(color: string | undefined): void {
  top = color;
  paintStatusBar();
}

/** Writes the theme's tokens as CSS variables on <html>; every screen reads them. */
export function applyTheme(id: string | undefined): void {
  const theme = themeById(id);
  const root = document.documentElement;
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(theme.tokens) as [keyof ThemeTokens, string][]) {
    root.style.setProperty(cssVarName(k), v);
    vars[cssVarName(k)] = v;
  }
  root.style.colorScheme = theme.kind;
  root.dataset.theme = theme.id;
  paintStatusBar();
  local.set(KEY, theme.id);
  // Read by the inline boot script in index.html, so the splash and first frame use this theme.
  local.set('theme-tokens', JSON.stringify(vars));
}

/** Applies the last used theme before the database opens, so there is no flash of the default colours. */
export function applyCachedTheme(): void {
  applyTheme(local.get(KEY) ?? config().defaultTheme);
}
