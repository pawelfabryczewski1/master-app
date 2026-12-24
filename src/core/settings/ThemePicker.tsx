import type { CSSProperties } from 'react';
import { updateSettings, useSettings } from '../data/settings';
import { t } from '../i18n';
import { minContrast } from '../theme/contrast';
import { THEMES, pickedTheme, tokenVars, type Theme } from '../theme/themes';
import { matchingTheme, useTodayLook } from '../today/looks';

/** Scopes a theme's colours to one element, so the preview uses the same classes as the real screens. */
const scoped = (theme: Theme): CSSProperties => tokenVars(theme.tokens);

function Swatch() {
  const r = 15, c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-2 p-2">
      <div className="min-w-0 flex-1 rounded-xl bg-surface p-2">
        <div className="truncate text-sm font-bold">{t.appearance.sample}</div>
        <div className="truncate text-xs text-muted">{t.appearance.sampleText}</div>
        <div className="mt-1 flex gap-1">
          <span className="h-2 flex-1 rounded-full bg-accent" />
          <span className="h-2 flex-1 rounded-full bg-info" />
          <span className="h-2 flex-1 rounded-full bg-notice" />
          <span className="h-2 flex-1 rounded-full bg-done" />
        </div>
      </div>
      <svg viewBox="0 0 40 40" className="size-12 shrink-0 -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--color-line)" strokeWidth="4" />
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--color-accent)" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * 0.35} />
      </svg>
    </div>
  );
}

/** Colours of the app: those that go with the Today page (the default), or one theme picked here. */
export function ThemePicker() {
  const picked = pickedTheme(useSettings());
  const look = useTodayLook();
  const matching = matchingTheme(look.id);
  const choose = (themeId: string | undefined) => void updateSettings({ themeId });
  const card = (on: boolean) => `w-full overflow-hidden rounded-2xl border-4 bg-bg text-left text-text ${on ? 'border-accent' : 'border-line'}`;
  return (
    <div className="px-4">
      <button onClick={() => choose(undefined)} aria-pressed={!picked} style={scoped(matching)} className={card(!picked)}>
        <Swatch />
        <span className="block bg-surface-2 px-3 py-2">
          <span className="block leading-tight font-semibold">{!picked && '✓ '}{t.appearance.match}</span>
          <span className="block text-sm text-muted">{t.appearance.matchText(look.name, matching.name)}</span>
        </span>
      </button>
      <p className="mt-2 text-sm text-muted">{t.appearance.matchHelp}</p>
      {(['dark', 'light'] as const).map((kind) => (
        <section key={kind} aria-labelledby={`themes-${kind}`}>
          <h3 id={`themes-${kind}`} className="mt-5 mb-2 font-semibold">{t.appearance[kind]}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(THEMES as readonly Theme[]).filter((x) => x.kind === kind).map((theme) => {
              const on = theme.id === picked?.id;
              return (
                <button key={theme.id} onClick={() => choose(theme.id)} aria-pressed={on} style={scoped(theme)} className={card(on)}>
                  <Swatch />
                  <span className="flex min-h-11 items-center justify-between gap-1 bg-surface-2 px-3 py-1">
                    <span className="text-sm leading-tight font-semibold">{on && '✓ '}{theme.name}</span>
                    <span className="shrink-0 text-xs text-muted">{minContrast(theme.tokens).toFixed(1)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p className="mt-3 text-sm text-muted">{t.appearance.help}</p>
    </div>
  );
}
