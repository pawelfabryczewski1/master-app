import { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { LogoMark } from '../brand/Logo';
import { t } from '../i18n';
import { Icon, type IconName } from '../ui/Icon';
import { ScrollRow } from '../ui/ScrollRow';
import { config } from '../config';
import type { Tab } from '../modules';
import { inSettings, tabOf } from './nav';

function NavItem({ to, icon, label, active, className = '' }: { to: string; icon: IconName; label: string; active: boolean; className?: string }) {
  return (
    <Link to={to} aria-current={active ? 'page' : undefined}
      className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[13px] font-semibold md:w-full md:flex-none md:rounded-2xl lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-base ${active ? 'text-accent md:bg-surface-2' : 'text-muted'} ${className}`}>
      <Icon name={icon} />
      {label}
    </Link>
  );
}

/**
 * Tabs at the bottom on a phone; a side menu (with Settings) from tablet width up. With only one or two
 * tabs the phone shows Settings as a tab as well, so the bar never holds a single button.
 */
export function MainNav({ tabs }: { tabs: Tab[] }) {
  const path = useLocation().pathname;
  const current = tabOf(path);
  return (
    <nav aria-label={t.nav.main} className="pb-safe flex border-t border-line bg-surface md:pt-safe md:order-first md:w-[calc(6rem+env(safe-area-inset-left))] md:flex-col md:gap-1 md:border-t-0 md:border-r md:pr-2 md:pl-[calc(0.5rem+env(safe-area-inset-left))] lg:w-56 lg:px-3">
      <div className="hidden justify-center py-3 md:flex sideways:hidden lg:justify-start lg:items-center lg:px-3"><LogoMark size={36} /><span className="ml-3 hidden truncate font-display text-xl font-bold lg:block">{config().name}</span></div>
      {tabs.map((p) => <NavItem key={p.key} to={p.sections[0].to} icon={p.icon} label={p.label} active={current === p.key} />)}
      <NavItem to="/settings" icon="settings" label={t.nav.settings} active={inSettings(path)} className={`md:mt-auto ${tabs.length > 2 ? 'hidden md:flex' : ''}`} />
    </nav>
  );
}

/** Top of every main screen: the tab's sections, and Settings on a phone. */
export function SectionBar({ tab }: { tab: Tab }) {
  const many = tab.sections.length > 1;
  /** Four need the whole width of a phone; more than that scroll sideways, starting at the one you are on. */
  const tight = tab.sections.length === 4;
  const scrolls = tab.sections.length > 4;
  const path = useLocation().pathname;
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = bar.current?.querySelector<HTMLElement>('.overflow-x-auto');
    const here = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && here) row.scrollLeft = here.offsetLeft - (row.clientWidth - here.offsetWidth) / 2;
  }, [path, tab]);
  const links = tab.sections.map((s) => (
    <NavLink key={s.to} to={s.to}
      className={({ isActive }) => `flex min-h-12 min-w-11 shrink-0 items-center justify-center border-b-[3px] font-bold ${scrolls ? 'px-1 text-base min-[480px]:text-lg' : tight ? 'text-[14px] min-[360px]:text-base min-[480px]:text-lg' : 'text-base min-[360px]:text-lg'} ${isActive ? 'border-accent text-text' : 'border-transparent text-muted'}`}>
      {s.label}
    </NavLink>
  ));
  return (
    <div ref={bar} className="pt-safe flex shrink-0 items-center pr-2 pl-4 md:pr-4">
      {scrolls ? <ScrollRow role="navigation" label={tab.label} className="-ml-4 min-w-0 flex-1" inner="py-0! pr-4 pl-3">{links}</ScrollRow> : many ? (
        <nav aria-label={tab.label} className={`flex min-w-0 flex-1 ${tight ? 'justify-between min-[430px]:justify-start min-[430px]:gap-5' : 'gap-3 min-[360px]:gap-5'}`}>{links}</nav>
      ) : <h1 className="flex min-h-12 flex-1 items-center text-2xl font-bold">{tab.sections[0].label}</h1>}
      <Link to="/settings" aria-label={t.nav.settings} className="flex size-12 shrink-0 items-center justify-center rounded-xl text-muted md:hidden"><Icon name="settings" /></Link>
    </div>
  );
}
